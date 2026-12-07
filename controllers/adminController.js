import Admin from "../models/adminSchema.js";
import generateToken from "../utils/generateToken.js";
import { friendlyError } from "../utils/friendlyError.js";

const adminSignup = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }
    if (String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters.",
      });
    }

    const existingAdmin = await Admin.findOne({ email: String(email).trim() });
    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message:
          "This email address is already registered. Please log in or use a different one.",
      });
    }

    const newAdmin = new Admin({ email: String(email).trim(), password });
    await newAdmin.save();
    return res.status(201).json({
      success: true,
      message: "Admin registered successfully",
    });
  } catch (error) {
    console.error("Admin signup error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const adminLogin = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const admin = await Admin.findOne({ email: String(email).trim() });

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    const isMatch = await admin.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Login successful",
      msg: "Login successful",
      token: generateToken(admin._id),
      userId: admin._id,
    });
  } catch (error) {
    console.error("Admin login error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

export { adminSignup, adminLogin };
