import {database} from '../../Controllers/myConnectionFile.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import redis from '../../Controllers/src/config/redis.js';
import crypto from 'crypto';
import { emailQueue } from '../../Controllers/src/queue/myQue.js';
export const SendEmailVerify = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {username,email} = rkv.body || {};
    try {
        if (!username || !username.trim() || !email || !email.trim()) return rspo.status(401).json({err:"Invalid Info"});
        
        const key = `otp:${rkv.sessionID}:${email}`;

        let isBlock = await redis.exists(`emailBlocked:${email}`);
        if (isBlock) {
            let ttl = await redis.ttl(`emailBlocked:${email}`);
            let timeInM = Math.ceil(ttl / 60);
            return rspo.status(429).send({err:`Because of Too many Attemps OTP verificaiton is block for next ${timeInM}M`})
        }

        // 🚫 cooldown (atomic)
        const cooldownSet = await redis.set(
            `isCoolDown:${email}`,
            "1",
            { NX: true, EX: 120 }
        );

        if (!cooldownSet) {
            rspo.set("Retry-After", "120");
            return rspo.status(429).send({
                err: "Under Cool Down",
                retryAfter: 120
            });
        }
        let [row] = await database.query("SELECT username, email FROM users WHERE username=? OR email=?",[username,email])

        if(row.some(crntRow=>crntRow.username === username)) return rspo.status(406).send({err:`${username} is Already taken`});
        if (row.some(crntRow=>crntRow.email === email)) return rspo.status(406).send({err:`Account Exists on ${email}`});
        if (!email ||
        !email.endsWith("@gmail.com") ||
       !/^[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)
         ) {
        return rspo.status(400).send({err:"Please Enter a valid Email"})
        }

        const otp = crypto.randomInt(100000, 1000000);
        
        await emailQueue.add("mail-job",{
            mail:email,
            subject:"Welcome To EchoNexy🎉",
            tempLate:"Wellcome",
            infoObj:{username,otp}
        },{
            attempts: 3,
            backoff: {
            type: "exponential",
            delay: 5000
            },
            removeOnComplete: 100,
            removeOnFail: 50
        })
        let hashOtp = crypto.createHash("sha256").update(otp.toString()).digest('hex')
        
            await redis.set(key,hashOtp,{
                EX:300
            });

        
            rkv.session.registrationEmail = email;
            rspo.status(200).send({pass:"Email Send"});
        
    
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
    
}

export const verifyEmail = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];

    let {username,email,inOTP} = rkv.body || {};
    
   try {
    if (
            !username?.trim() || !email?.trim() || !inOTP?.trim()
        ) {
            return rspo.status(401).send({err:"Unauthorized Request"})
        }
        if (rkv.session.registrationEmail !== email) return rspo.status(401).send({err:"Request a verification code first"});
        const key = `otp:${rkv.sessionID}:${email}`;
        let storeOtp = await redis.get(key);
        
        if (!storeOtp) {
            return rspo.status(400).send({err:"OTP! expired"})
        }
        const attemps = await redis.incr(`otp_attemps:${email}`);
        if (attemps === 1) {
            await redis.expire(`otp_attemps:${email}`,300);
        }

        if (attemps >= 5) {
            await redis.set(`emailBlocked:${email}`,"1",{
                EX:600
            })
            return rspo.status(429).send({err:"Too many attemps"})
        }

        const hashInput = crypto.createHash("sha256").update(inOTP).digest("hex");
        if (hashInput !== storeOtp) {
            return rspo.status(401).send({err:"Invalid OTP"});
        }
        const verified = await redis.eval(
            "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end " +
            "redis.call('DEL', KEYS[1], KEYS[3]); redis.call('SET', KEYS[2], '1', 'EX', 300); return 1",
            { keys: [key, `emailVerified:${rkv.sessionID}:${email}`, `otp_attemps:${email}`], arguments: [hashInput] }
        );
        if (!verified) return rspo.status(401).send({err:"OTP expired"});

        rspo.status(201).send({pass:"Otp Verifed"})
      
        
   } catch (error) {
    console.log(error.message)
    rspo.status(500).send({err:"server side error",details:error.message})
   } finally {
        completeRequest(crntIP,crntAPI)
   }
}