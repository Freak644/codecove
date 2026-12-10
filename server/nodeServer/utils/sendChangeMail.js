import geoip from "geoip-lite";
import { UAParser } from "ua-parser-js";
import { emailQueue } from "../Controllers/src/queue/myQue.js";

export const sendChangePassMail = async (rkv,email,newToken_id,username) => {
    
    const userAgent = rkv.headers["user-agent"] || "";
     const crntIP = rkv.userIp;
    const geo = geoip.lookup(crntIP);
    const parser = new UAParser(userAgent);
    const uAresult = parser.getResult();

    const loginTime = new Date();
        const formattedTime = loginTime.toLocaleString('en-US', {
            timeZone: geo?.timezone,   
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
        });
        let emailObj = {
            username,
            os:uAresult?.os.name || "",
            browser:uAresult?.browser.name || "",
            city:geo?.city,
            region:geo?.region,
            country:geo?.country,
            time:formattedTime,
            activity_url:`${process.env.FRONTEND_URL}/resetPassword/${newToken_id}`
        }
        await emailQueue.add("mail-job",{
            mail:email,
            subject:"Password Changed",
            tempLate:"password",
            infoObj:emailObj
        },{
            attempts: 3,
            backoff: {
            type: "exponential",
            delay: 5000
            },
            removeOnComplete: 100,
            removeOnFail: 50
        })
}