import AsyncHandler from "express-async-handler";
import User from "../models/userSchema.js";
import jwt from "jsonwebtoken";
import { friendlyError } from "../utils/friendlyError.js";

const protect = AsyncHandler(async (req, res, next) => {
  try {
    let token = req.headers.token;
    if (!token && req.headers.authorization) {
      if (req.headers.authorization.startsWith("Bearer ")) {
        token = req.headers.authorization.split(" ")[1];
      } else {
        token = req.headers.authorization;
      }
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Please log in again to continue.",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);
    const isUser = await User.findOne({ _id: decoded.id });
    if (!isUser) {
      return res.status(401).json({
        success: false,
        message: "Please log in again to continue.",
      });
    }

    req.user = isUser;
    next();
  } catch (error) {
    console.error("User auth error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status === 500 ? 401 : status).json({
      success: false,
      message: status === 500 ? "Please log in again to continue." : message,
    });
  }
});

export default protect;
