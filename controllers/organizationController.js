import Organization from "../models/organizationSchema.js";
import generateToken from "../utils/generateToken.js";
import User from "../models/userSchema.js";
import { friendlyError } from "../utils/friendlyError.js";

const organizationSignup = async (req, res) => {
  try {
    const {
      orgName,
      organizationType,
      licenseNo,
      contactPerson,
      email,
      phone,
      address,
      city,
      state,
      pincode,
      password,
    } = req.body || {};

    if (
      !orgName ||
      !organizationType ||
      !licenseNo ||
      !contactPerson ||
      !email ||
      !phone ||
      !address ||
      !city ||
      !state ||
      !pincode ||
      !password
    ) {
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

    const newOrg = new Organization({
      orgName,
      organizationType,
      licenseNo,
      contactPerson,
      email,
      phone,
      address,
      city,
      state,
      pincode,
      password,
    });

    await newOrg.save();

    return res.status(201).json({
      success: true,
      message: "Organization registered successfully",
      msg: "Organization registered successfully",
      data: newOrg,
    });
  } catch (error) {
    console.error("Organization signup error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const organizationLogin = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const org = await Organization.findOne({ email });
    if (!org) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    const isMatch = await org.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password.",
      });
    }

    const token = generateToken(org._id);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      msg: "Login successful",
      token,
      data: org,
    });
  } catch (error) {
    console.error("Organization login error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const fetchOrgDetails = async (req, res) => {
  try {
    const id = req.organization._id;

    // Fetch organization details
    const getOrgDetails = await Organization.findById(id);
    if (!getOrgDetails) {
      return res.status(404).json({
        success: false,
        message: "Organization not found.",
      });
    }

    // Count only verified donors linked to this organization
    const userCount = await User.countDocuments({
      organizationId: id,
      isVerified: true,
    });

    return res.status(200).json({
      success: true,
      message: "Details fetched successfully",
      msg: "Details fetched successfully",
      data: {
        organization: getOrgDetails,
        totalUsers: userCount,
      },
    });
  } catch (error) {
    console.error("Fetch organization details error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const updateOrgInfo = async (req, res) => {
  try {
    const id = req.organization._id;
    const updateDetails = await Organization.findByIdAndUpdate(id, req.body, {
      new: true,
    });
    if (!updateDetails) {
      return res.status(404).json({
        success: false,
        message: "Organization not found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Organization updated successfully",
      msg: "org data updated successfully",
      data: updateDetails,
    });
  } catch (error) {
    console.error("Update organization info error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const orgId = req.organization._id;
    const limit = parseInt(req.query.limit) || 10;
    const lastId = req.query.lastId; // for infinite scroll
    const search = req.query.search?.trim() || "";

    const filter = {
      userType: "organization",
      organizationId: orgId,
      isVerified: true,
    };

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    if (lastId) {
      // Fetch users older than last fetched user
      const lastUser = await User.findById(lastId);
      if (lastUser) {
        filter.createdAt = { $lt: lastUser.createdAt };
      }
    }

    const users = await User.find(filter)
      .sort({ createdAt: -1 }) // latest first
      .limit(limit);

    const totalFetched = users.length;
    const hasMore = totalFetched === limit; // if less than limit, no more users

    return res.status(200).json({
      success: true,
      message: "Users fetched successfully",
      msg: "Users fetched successfully",
      users,
      hasMore,
      lastId: users.length ? users[users.length - 1]._id : null,
    });
  } catch (error) {
    console.error("Get organization users error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const removeUserDetails = async (req, res) => {
  try {
    const id = req.params.id;
    const deleteUser = await User.findByIdAndDelete(id);
    if (!deleteUser) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "User details removed successfully",
      msg: "user details removed successfully",
    });
  } catch (error) {
    console.error("Remove user error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const updateUserDetails = async (req, res) => {
  try {
    let targetUserId;

    // ORGANIZATION UPDATING MEMBER
    if (req.organization) {
      const loggedInOrgId = req.organization._id;
      targetUserId = req.params.id;

      const targetUser = await User.findById(targetUserId);
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      // Allow updating user even if they don't have orgId yet
      // (before joining)
      if (
        targetUser.organizationId &&
        targetUser.organizationId.toString() !== loggedInOrgId.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized to update this user.",
        });
      }
    }

    // NORMAL USER UPDATING THEIR PROFILE
    else if (req.user) {
      targetUserId = req.user._id;
    }

    // REMOVE RESTRICTED FIELDS
    const blocked = [
      "userType",
      "organizationId",
      "_id",
      "otp",
      "isVerified",
    ];

    const updates = { ...req.body };
    blocked.forEach((key) => delete updates[key]);

    // STATUS LOGIC
    if (req.body.status === "completed") {
      updates.isActive = false;
      updates.status = "completed";
    }

    // FIXED LOCATION LOGIC
    if ("latitude" in req.body && "longitude" in req.body) {
      updates.location = {
        type: "Point",
        coordinates: [
          Number(req.body.longitude),
          Number(req.body.latitude),
        ],
      };
    }

    const updatedUser = await User.findByIdAndUpdate(
      targetUserId,
      updates,
      { new: true }
    );

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User updated successfully",
      msg: "User updated successfully",
      data: updatedUser,
    });
  } catch (error) {
    console.error("Update user details error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const organizationLink = async (req, res) => {
  try {
    const orgId = req.body.orgId || req.organization?._id;

    if (!orgId) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const organization = await Organization.findById(orgId);
    if (!organization) {
      return res.status(404).json({
        success: false,
        message: "Organization not found.",
      });
    }

    const baseUrl =
      process.env.FRONTEND_URL || "https://bloodmeapi.eurolinktechnologies.com";
    const joinLink = `${baseUrl}/join-org?org_id=${orgId}`;
    const deepLink = `bloodme://register?org_id=${orgId}`;

    return res.status(200).json({
      success: true,
      message: "Organization join link created successfully",
      link: joinLink,
      webLink: joinLink,
      deepLink: deepLink,
      orgId: orgId,
      orgName: organization.orgName,
    });
  } catch (error) {
    console.error("Create organization link error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getAllOrganizations = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const organizations = await Organization.find()
      .skip(skip)
      .limit(limit);
    const total = await Organization.countDocuments();
    return res.status(200).json({
      success: true,
      message: "Organizations fetched successfully",
      msg: "Organizations fetched successfully",
      data: organizations,
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Fetch organizations error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};


export {
  organizationSignup,
  organizationLogin,
  fetchOrgDetails,
  updateOrgInfo,
  getAllUsers,
  removeUserDetails,
  updateUserDetails,
  organizationLink,
  getAllOrganizations
};
