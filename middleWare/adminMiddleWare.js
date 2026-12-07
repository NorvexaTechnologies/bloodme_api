import AsyncHandler from "express-async-handler";
import jwt from "jsonwebtoken";
import Admin from "../models/adminSchema.js";
import { friendlyError } from "../utils/friendlyError.js";

const protectAdmin = AsyncHandler(async (req, res, next) => {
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

    const admin = await Admin.findById(decoded.id);

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: "Please log in again to continue.",
      });
    }

    req.admin = admin;
    next();
  } catch (error) {
    console.error("Admin auth error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status === 500 ? 401 : status).json({
      success: false,
      message: status === 500 ? "Please log in again to continue." : message,
    });
  }
});

export default protectAdmin;
