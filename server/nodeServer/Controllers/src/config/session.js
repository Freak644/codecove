import session from "express-session";
import { RedisStore } from "connect-redis";
import redis from "./redis.js";

const store = new RedisStore({
  client: redis
});


const sessionConfig = session({
  store,
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" ? true : "auto",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24
  }
});

export default sessionConfig;