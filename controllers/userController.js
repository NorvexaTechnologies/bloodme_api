import User from "../models/userSchema.js";
import generateToken from "../utils/generateToken.js";
import { sendOtpMail } from "./sendOtp.js";
import { transporter } from "../config/nodeMailer.js";
import { friendlyError } from "../utils/friendlyError.js";
import jwt from "jsonwebtoken";
import BloodRequest from "../models/bloodrequestSchema.js";
import AcceptRequest from "../models/acceptRequestSchema.js";
import mongoose from "mongoose";

const otpExpiryMap = new Map();

const userSignup = async (req, res) => {
  try {
    const {
      name,
      email,
      dateOfBirth,
      gender,
      password,
      phoneNumber,
      bloodType,
      height,
      weight,
    } = req.body || {};

    if (!name || !email || !password || !phoneNumber || !bloodType) {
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

    const isExist = await User.findOne({ email });
    if (isExist) {
      return res.status(409).json({
        success: false,
        message:
          "This email address is already registered. Please log in or use a different one.",
      });
    }

    const bodyOrgId =
      req.body?.orgId && mongoose.Types.ObjectId.isValid(req.body.orgId)
        ? req.body.orgId
        : null;
    const organizationId = req.organization
      ? req.organization._id
      : bodyOrgId;
    const userType = organizationId ? "organization" : "individual";

    // Generate secure 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000);
    const expiryTime = Date.now() + 10 * 60 * 1000; // 10 minutes expiry
    otpExpiryMap.set(email, expiryTime);

    const newUser = await User.create({
      name,
      email,
      dateOfBirth,
      gender,
      phoneNumber,
      password,
      bloodType,
      otp,
      userType,
      organizationId,
      height,
      weight,
    });

    try {
      await sendOtpMail(email, otp);
    } catch (emailErr) {
      await User.deleteOne({ _id: newUser._id }).catch(() => {});
      otpExpiryMap.delete(email);
      throw emailErr;
    }

    return res.status(201).json({
      success: true,
      message: `Account created. OTP sent to ${email} for verification.`,
      msg: `User created. OTP sent to ${email} for verification.`,
      userId: newUser._id,
      type: userType,
      underOrganization: Boolean(organizationId),
    });
  } catch (error) {
    console.error("User signup error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body || {};

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // Check expiry from Map
    const expiryTime = otpExpiryMap.get(email);
    if (!expiryTime || Date.now() > expiryTime) {
      // OTP expired — delete unverified user from DB
      await User.deleteOne({ email });
      otpExpiryMap.delete(email);

      return res.status(400).json({
        success: false,
        message: "This OTP has expired. Please request a new one.",
      });
    }

    // Check OTP match
    if (user.otp === Number(otp)) {
      user.isVerified = true;
      user.otp = null;
      if (req.body.fcmToken) {
        user.fcmToken = req.body.fcmToken;
      }

      await user.save();
      otpExpiryMap.delete(email);

      return res.status(200).json({
        success: true,
        message: "Email verified successfully",
        msg: "Email verified successfully",
      });
    }

    return res.status(400).json({
      success: false,
      message: "The OTP you entered is incorrect.",
    });
  } catch (error) {
    console.error("OTP verification error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const userLogin = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const existUser = await User.findOne({ email });

    if (!existUser) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    if (existUser.isVerified === false) {
      return res.status(400).json({
        success: false,
        message: "Please verify your email before logging in.",
      });
    }

    const isMatch = await existUser.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    if (req.body.fcmToken) {
      existUser.fcmToken = req.body.fcmToken;
      await existUser.save();
    }

    return res.status(200).json({
      success: true,
      message: "Login successful",
      msg: "Login successful",
      token: generateToken(existUser._id),
      userId: existUser._id,
    });
  } catch (error) {
    console.error("User login error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(200).json({
        success: true,
        message: "If this email is registered, an OTP has been sent.",
      });
    }

    // Create JWT token (valid for 10 minutes)
    const token = jwt.sign(
      { id: user._id, email: user.email },
      process.env.JWT_SECRET_KEY,
      { expiresIn: "10m" }
    );

    const baseUrl =
      process.env.FRONTEND_URL || "https://bloodmeapi.eurolinktechnologies.com";
    const resetLink = `${baseUrl}/reset-password/${token}`;

    const mailOptions = {
      from: `"BloodMe" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Password Reset Request",
      html: `
        <p>Click the link below to reset your password (valid for 10 minutes):</p>
        <a href="${resetLink}">${resetLink}</a>
      `,
    };

    await transporter.sendMail(mailOptions);
    return res.status(200).json({
      success: true,
      message: "If this email is registered, an OTP has been sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body || {};

    if (!token || !password) {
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

    // Verify JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);

    // Find user by decoded ID
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // Update password (pre-save hook hashes it)
    user.password = password;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password reset successful",
      msg: "Password reset successful",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const search = req.query.search || "";

    const searchFilter = search
      ? {
        $or: [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
          { phoneNumber: { $regex: search, $options: "i" } },
          { bloodType: { $regex: search, $options: "i" } },
        ]
      }
      : {};

    // Count filtered users
    const totalUsers = await User.countDocuments(searchFilter);
    const totalPages = Math.ceil(totalUsers / limit);

    // Fetch filtered + paginated users
    const users = await User.aggregate([
      { $match: searchFilter },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },

      {
        $lookup: {
          from: 'acceptrequests',
          localField: '_id',
          foreignField: 'donorId',
          as: 'donationRecords',
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$status", "completed"] }
              }
            }
          ]
        }
      },
      {
        $addFields: {
          lastDonation: { $max: '$donationRecords.createdAt' }
        }
      },
      {
        $project: {
          _id: 1, name: 1, email: 1, bloodType: 1, donationCount: 1,
          isAvailableDonor: 1, phoneNumber: 1, dateOfBirth: 1, weight: 1,
          height: 1, createdAt: 1, updatedAt: 1, lastDonation: 1,
        }
      }
    ]);

    return res.status(200).json({
      success: true,
      message: "Details fetched successfully",
      msg: "Details fetched successfully",
      users,
      currentPage: page,
      totalPages,
      totalUsers
    });

  } catch (error) {
    console.error("Get all users error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getUserDetails = async (req, res) => {
  try {
    const userId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Some of the information sent is invalid. Please try again.",
      });
    }

    // Populate the organization details if organizationId exists
    const user = await User.findById(userId)
      .populate("organizationId", {
        orgName: 1,
        contactPerson: 1,
        email: 1,
        phone: 1,
        address: 1,
        city: 1,
        state: 1,
        pincode: 1,
        organizationType: 1,
      });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const donationStatuses = ["approved", "completed"];

    const [donationCount, latestDonation] = await Promise.all([
      AcceptRequest.countDocuments({
        donorId: user._id,
        status: { $in: donationStatuses },
      }),
      AcceptRequest.findOne({
        donorId: user._id,
        status: { $in: donationStatuses },
      })
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
    ]);

    let lastDonationTime = "No donations yet";
    let lastDonationDate = user.latestDonationDate || null;

    if (latestDonation) {
      const latestDate = new Date(
        latestDonation.updatedAt || latestDonation.createdAt
      );
      lastDonationDate = latestDate;
      lastDonationTime = latestDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } else if (lastDonationDate) {
      lastDonationTime = new Date(lastDonationDate).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User data fetched successfully",
      msg: "User data fetched successfully",
      data: {
        user,
        totalDonations: donationCount,
        lastDonation: lastDonationTime,
        lastDonationDate,
      },
    });

  } catch (error) {
    console.error("Get user details error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getNearbyEligibleDonors = async (req, res) => {
  try {
    const { latitude, longitude, bloodGroup, radius = 5000 } = req.body || {};

    if (!latitude || !longitude) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit) || 10, 1);

    // Find users of same blood group nearby (geospatial query)
    const nearbyUsers = await User.find({
      bloodGroup,
      location: {
        $near: {
          $geometry: { type: "Point", coordinates: [longitude, latitude] },
          $maxDistance: radius, // meters
        },
      },
    });

    // Filter to only users eligible to donate (no donation in last 90 days)
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const eligibleDonors = [];

    for (const user of nearbyUsers) {
      const lastDonation = await AcceptRequest.findOne({
        donationId: user._id,
        status: "completed",
      }).sort({ updatedAt: -1 });

      if (!lastDonation || new Date(lastDonation.updatedAt) < ninetyDaysAgo) {
        eligibleDonors.push(user);
      }
    }

    if (eligibleDonors.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No eligible donors found nearby.",
      });
    }

    // Apply pagination in-memory (geospatial + eligibility filter makes DB-level skip/limit complex)
    const totalItems = eligibleDonors.length;
    const totalPages = Math.ceil(totalItems / limit);
    const skip = (page - 1) * limit;
    const paginatedDonors = eligibleDonors.slice(skip, skip + limit);

    return res.status(200).json({
      success: true,
      message: "Nearby eligible donors fetched successfully",
      msg: "Nearby eligible donors fetched successfully",
      page,
      totalPages,
      totalItems,
      data: paginatedDonors,
    });
  } catch (error) {
    console.error("Get nearby eligible donors error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};


const leaveOrg = async (req, res) => {
  try {
    const id = req.user._id;

    const isExist = await User.findByIdAndUpdate(
      id,
      { organizationId: null, userType: "individual" },
      { new: true }
    );
    if (isExist) {
      return res.status(200).json({
        success: true,
        message: "Left organization successfully.",
        msg: "user leave the organization successfully",
      });
    }
    return res.status(404).json({
      success: false,
      message: "User not found.",
    });
  } catch (error) {
    console.error("Leave organization error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// Update FCM Token
const updateFcmToken = async (req, res) => {
  try {
    const { fcmToken } = req.body || {};
    if (!fcmToken) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }
    await User.findByIdAndUpdate(req.user._id, { fcmToken });
    return res.status(200).json({
      success: true,
      message: "FCM token updated successfully",
      msg: "FCM token updated successfully",
    });
  } catch (error) {
    console.error("Update FCM token error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

export {
  userSignup,
  userLogin,
  verifyOtp,
  getAllUsers,
  getUserDetails,
  getNearbyEligibleDonors,
  forgotPassword,
  resetPassword,
  leaveOrg,
  updateFcmToken,
};
