import AsyncHandler from "express-async-handler";
import jwt from "jsonwebtoken";
import Organization from "../models/organizationSchema.js";
import { friendlyError } from "../utils/friendlyError.js";

const protectOrganization = AsyncHandler(async (req, res, next) => {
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

    const org = await Organization.findById(decoded.id);

    if (!org) {
      return res.status(401).json({
        success: false,
        message: "Please log in again to continue.",
      });
    }

    req.organization = org;
    next();
  } catch (error) {
    console.error("Organization auth error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status === 500 ? 401 : status).json({
      success: false,
      message: status === 500 ? "Please log in again to continue." : message,
    });
  }
});

export default protectOrganization;
