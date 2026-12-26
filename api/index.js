import app from "../dist/app.js";
import { redisService } from "../dist/lib/redis.js";

let redisInitPromise = null;

export default async function handler(req, res) {
    if (!redisInitPromise) {
        redisInitPromise = redisService.connect().catch((error) => {
            console.error("Failed to connect Redis in serverless handler:", error);
            redisInitPromise = null;
        });
    }

    await redisInitPromise;
    return app(req, res);
}
