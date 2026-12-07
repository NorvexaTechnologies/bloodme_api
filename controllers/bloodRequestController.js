import BloodRequest from "../models/bloodrequestSchema.js";
import User from "../models/userSchema.js";
import AcceptRequest from "../models/acceptRequestSchema.js";
import { sendPushNotification, sendMulticastNotification } from "../utils/firebase.js";
import { friendlyError } from "../utils/friendlyError.js";


// CREATE BLOOD REQUEST AND NOTIFY DONORS
const bloodRequest = async (req, res) => {
  try {
    const {
      requesterId,
      bloodGroup,
      bloodType,
      units,
      patientName,
      hospitalAddress,
      hospitalName,
      phoneNumber,
      notes,
      location,
      priority,
    } = req.body || {};

    const actualRequesterId = requesterId || req.user?._id;
    const actualBloodGroup = bloodGroup || bloodType;

    const longitude = location?.coordinates?.[0] ?? req.body.longitude ?? req.body.lng;
    const latitude = location?.coordinates?.[1] ?? req.body.latitude ?? req.body.lat;

    if (longitude === undefined || latitude === undefined || isNaN(Number(longitude)) || isNaN(Number(latitude))) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    if (!actualRequesterId || !actualBloodGroup) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const newRequest = new BloodRequest({
      requesterId: actualRequesterId,
      bloodGroup: actualBloodGroup,
      units: units || 1,
      patientName,
      hospitalAddress,
      hospitalName,
      phoneNumber,
      notes,
      location: {
        type: "Point",
        coordinates: [Number(longitude), Number(latitude)],
      },
      priority: priority || "moderate",
      status: "pending",
      isActive: true,
    });

    const savedRequest = await newRequest.save();

    // Send push notification to matching donors
    try {
      const donors = await User.find({
        bloodType: actualBloodGroup,
        _id: { $ne: actualRequesterId },
        fcmToken: { $exists: true, $ne: null },
      }).select("fcmToken");

      const tokens = donors.map((d) => d.fcmToken).filter(Boolean);
      if (tokens.length > 0) {
        await sendMulticastNotification(tokens, {
          title: `Blood Needed: ${actualBloodGroup}`,
          body: `A new blood request for ${actualBloodGroup} has been made at ${hospitalName || 'a hospital nearby'}.`,
          data: {
            requestId: savedRequest._id.toString(),
            type: "blood_request",
          },
        });
      }
    } catch (notifErr) {
      console.error("Error sending push notification for blood request:", notifErr);
    }

    return res.status(201).json({
      success: true,
      message: "Blood request created successfully",
      msg: "Blood request created successfully",
      data: savedRequest,
    });
  } catch (error) {
    console.error("Create blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// DONOR RESPONDS TO BLOOD REQUEST
// -------------------------
// Donor respond
// -------------------------
const approveRespond = async (req, res) => {
  try {
    const donorId = req.user._id;
    const requestId = req.params.id;

    // Get donor details
    const donor = await User.findById(donorId).select(
      "name phoneNumber bloodType organizationId"
    );

    const request = await BloodRequest.findById(requestId);
    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    // Create/update AcceptRequest
    let saveAccept = await AcceptRequest.findOneAndUpdate(
      { requestId, donorId },
      {
        organizationId: donor?.organizationId || null,
        status: "approved",
      },
      { new: true, upsert: true }
    );

    // Sync donor's donation count and latest donation date immediately
    const updatedDonationCount = await AcceptRequest.countDocuments({
      donorId,
      status: { $in: ["approved", "completed"] },
    });
    await User.findByIdAndUpdate(donorId, {
      donationCount: updatedDonationCount,
      latestDonationDate: new Date(),
    });

    saveAccept = await saveAccept.populate(
      "donorId",
      "name phoneNumber bloodType"
    );

    // Send push notification to requester
    try {
      const requester = await User.findById(request.requesterId).select("fcmToken");
      if (requester?.fcmToken) {
        await sendPushNotification(requester.fcmToken, {
          title: "Donor Found!",
          body: `${donor?.name || "A donor"} has offered to donate blood for your request.`,
          data: {
            requestId: requestId.toString(),
            donorId: donorId.toString(),
            type: "donor_response",
          },
        });
      }
    } catch (notifErr) {
      console.error("Error sending push notification to requester:", notifErr);
    }

    return res.status(200).json({
      success: true,
      message: "Donor confirmed donation & notification sent!",
      msg: "Donor confirmed donation & notification sent!",
      savedResponse: saveAccept,
      bloodRequestStatus: request.status,
    });
  } catch (error) {
    console.error("Approve respond error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const acceptBloodRequest = async (req, res) => {
  try {
    const requestId = req.params.id;
    const { donorId } = req.body || {};
    const requesterId = req.user._id;

    if (!donorId) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    // Find the blood request
    const request = await BloodRequest.findById(requestId);
    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    // Only the requester can mark the donation as completed
    if (request.requesterId.toString() !== requesterId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You cannot complete this donation.",
      });
    }

    // Update AcceptRequest record
    const acceptRecord = await AcceptRequest.findOneAndUpdate(
      { requestId, donorId },
      { status: "completed" },
      { new: true, upsert: true } // create if it doesn't exist
    );

    // Update BloodRequest status
    request.status = "completed";
    request.selectedDonor = donorId;
    await request.save();

    // Update donor's donation count and latest donation date without double-counting
    const donor = await User.findById(donorId);
    if (donor) {
      donor.donationCount = await AcceptRequest.countDocuments({
        donorId,
        status: { $in: ["approved", "completed"] },
      });
      donor.latestDonationDate = new Date();

      await donor.save();

      // Notify donor that their donation was confirmed
      if (donor?.fcmToken) {
        try {
          await sendPushNotification(donor.fcmToken, {
            title: "Donation Confirmed! ❤️",
            body: "Thank you for saving a life! Your blood donation has been successfully confirmed.",
            data: {
              requestId: requestId.toString(),
              type: "donation_completed",
            },
          });
        } catch (notifErr) {
          console.error("Error sending push notification to donor:", notifErr);
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: "Donation completed successfully",
      msg: "Donation completed successfully",
      acceptRecord,
      updatedBloodRequest: request,
    });
  } catch (error) {
    console.error("Accept blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// REJECT BLOOD REQUEST
const rejectBloodRequest = async (req, res) => {
  try {
    const { requestId, donorId } = req.body || {};

    if (!requestId || !donorId) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    // Update the AcceptRequest only
    const updatedAccept = await AcceptRequest.findOneAndUpdate(
      { requestId, donorId },
      { status: "rejected" },
      { new: true, upsert: true } // upsert: create record if it doesn't exist
    );

    return res.status(200).json({
      success: true,
      message: "Donor response updated successfully",
      msg: "Donor response updated successfully",
      data: updatedAccept,
    });
  } catch (error) {
    console.error("Reject blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};


const getAllRequestByStatus = async (req, res) => {
  try {
    const userId = req.user._id;
    const { status } = req.query;

    // Pagination
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit) || 10, 1);
    const skip = (page - 1) * limit;

    // Validation
    const allowedStatus = ["approved", "accepted", "completed"];
    if (status && !allowedStatus.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Some of the information sent is invalid. Please try again.",
      });
    }

    // Build filter query
    const filter = { donorId: userId };
    if (status) filter.status = status;

    const totalItems = await AcceptRequest.countDocuments(filter);
    const totalPages = Math.ceil(totalItems / limit);

    const acceptedRequests = await AcceptRequest.find(filter)
      .populate("requestId", "bloodGroup units hospitalName phoneNumber notes")
      .populate("donorId", "name bloodType phoneNumber email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return res.status(200).json({
      success: true,
      message: "Accepted requests fetched successfully",
      msg: "Accepted requests fetched successfully",
      statusFilter: status || "all",
      page,
      totalPages,
      totalItems,
      data: acceptedRequests,
    });
  } catch (error) {
    console.error("Get requests by status error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// GET ALL ACTIVE BLOOD REQUESTS
const getAllBloodRequest = async (req, res) => {
  try {
    const userId = req.user._id;
    const userLat = parseFloat(req.query.lat);
    const userLng = parseFloat(req.query.lng);

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const expiryCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    let requests = [];
    const baseQuery = {
      isActive: true,
      requesterId: { $ne: userId },
      status: "pending",
      createdAt: { $gte: expiryCutoff },
    };

    // Auto-expire stale pending requests older than 7 days
    await BloodRequest.updateMany(
      { isActive: true, status: "pending", createdAt: { $lt: expiryCutoff } },
      { $set: { isActive: false } }
    );

    let total = 0;
    if (userLat && userLng && !isNaN(userLat) && !isNaN(userLng)) {
      // Update user location in parallel with fetching requests and count
      const [, geoRequests, count] = await Promise.all([
        User.findByIdAndUpdate(userId, {
          location: {
            type: "Point",
            coordinates: [userLng, userLat],
          },
        }),
        BloodRequest.aggregate([
          {
            $geoNear: {
              near: { type: "Point", coordinates: [userLng, userLat] },
              distanceField: "distance",
              spherical: true,
              query: baseQuery,
            },
          },
          { $sort: { createdAt: -1 } },
          { $skip: skip },
          { $limit: limit },
        ]),
        BloodRequest.countDocuments(baseQuery),
      ]);
      requests = geoRequests;
      total = count;
    } else {
      // Fallback when location is not available
      const [plainRequests, count] = await Promise.all([
        BloodRequest.find(baseQuery)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        BloodRequest.countDocuments(baseQuery),
      ]);
      requests = plainRequests;
      total = count;
    }

    if (requests.length > 0) {
      const requestIds = requests.map((r) => r._id);
      const userAccepts = await AcceptRequest.find({
        donorId: userId,
        requestId: { $in: requestIds },
      })
        .select("requestId status")
        .lean();

      const acceptStatusMap = new Map(
        userAccepts.map((a) => [a.requestId.toString(), a.status])
      );

      requests = requests.map((r) => {
        const donationStatus = acceptStatusMap.get(r._id.toString()) || null;
        return {
          ...r,
          userDonationStatus: donationStatus,
          isDonated: donationStatus === "approved" || donationStatus === "completed",
        };
      });
    }

    return res.status(200).json({
      success: true,
      message: "Requests fetched",
      msg: "Requests fetched",
      data: requests,
      page,
      totalPages: Math.ceil(total / limit),
      totalItems: total,
      hasMore: page * limit < total,
    });
  } catch (error) {
    console.error("Get all blood requests error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// GET BLOOD REQUEST BY ID
const getBloodRequest = async (req, res) => {
  try {
    const request = await BloodRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Request fetched",
      msg: "Request fetched",
      data: request,
    });
  } catch (error) {
    console.error("Get blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// GET USER BLOOD REQUEST HISTORY (ADMIN)
const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit) || 10, 1);
    const skip = (page - 1) * limit;

    const filter = { requesterId: user._id };
    const totalItems = await BloodRequest.countDocuments(filter);
    const totalPages = Math.ceil(totalItems / limit);

    const history = await BloodRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return res.status(200).json({
      success: true,
      message: "User history fetched",
      msg: "User history fetched",
      page,
      totalPages,
      totalItems,
      data: history,
    });
  } catch (error) {
    console.error("Get user history error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// GET LOGGED-IN USER BLOOD REQUEST HISTORY
const getHistory = async (req, res) => {
  try {
    const userId = req.user._id;

    // Validate user
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit) || 10, 1);
    const skip = (page - 1) * limit;

    const filter = { donorId: userId, status: { $in: ["approved", "completed"] } };

    const totalItems = await AcceptRequest.countDocuments(filter);
    const totalPages = Math.ceil(totalItems / limit);

    const history = await AcceptRequest.find(filter)
      .populate({
        path: "requestId",
        select: "hospitalName patientName hospitalAddress createdAt units bloodGroup priority phoneNumber notes",
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return res.status(200).json({
      success: true,
      message: "Completed history fetched successfully",
      msg: "Completed history fetched successfully",
      statusFilter: "completed",
      count: totalItems,
      page,
      totalPages,
      totalItems,
      data: history,
    });
  } catch (error) {
    console.error("Get donation history error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};


const getDonorsList = async (req, res) => {
  try {
    const requestId = req.params.id;

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit) || 10, 1);
    const skip = (page - 1) * limit;

    const filter = { requestId };
    const totalItems = await AcceptRequest.countDocuments(filter);
    const totalPages = Math.ceil(totalItems / limit);

    const donors = await AcceptRequest.find(filter)
      .populate("donorId", "name bloodType phoneNumber email")
      .select("donorId remarks distanceInKm status createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return res.status(200).json({
      success: true,
      message: "Donors list fetched successfully",
      msg: "Donors list fetched successfully",
      page,
      totalPages,
      totalItems,
      data: donors,
    });
  } catch (error) {
    console.error("Get donors list error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const getBloodUnits = async (req, res) => {
  try {
    const unitsCount = await BloodRequest.countDocuments({ status: 'completed' });
    return res.status(200).json({
      success: true,
      message: "Count fetched successfully",
      msg: "count fetched successfully",
      count: unitsCount,
    });
  } catch (error) {
    console.error("Get blood units error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// GET LOGGED-IN USER'S OWN POSTED BLOOD REQUESTS + DONOR RESPONSES
const getMyRequests = async (req, res) => {
  try {
    const userId = req.user._id;
    const requests = await BloodRequest.find({ requesterId: userId })
      .sort({ createdAt: -1 })
      .lean();

    if (requests.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Your blood requests fetched successfully",
        data: [],
      });
    }

    const requestIds = requests.map((r) => r._id);
    const accepts = await AcceptRequest.find({ requestId: { $in: requestIds } })
      .populate("donorId", "name bloodType phoneNumber email")
      .select("requestId donorId remarks distanceInKm status createdAt updatedAt")
      .sort({ createdAt: -1 })
      .lean();

    const donorMap = new Map();
    for (const accept of accepts) {
      const key = accept.requestId.toString();
      if (!donorMap.has(key)) donorMap.set(key, []);
      donorMap.get(key).push(accept);
    }

    const enriched = requests.map((r) => {
      const donors = donorMap.get(r._id.toString()) || [];
      return {
        ...r,
        donors,
        donorCount: donors.length,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Your blood requests fetched successfully",
      data: enriched,
    });
  } catch (error) {
    console.error("Get my blood requests error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// CLOSE / MARK FULFILLED BLOOD REQUEST (OWNER ONLY)
const closeBloodRequest = async (req, res) => {
  try {
    const request = await BloodRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    if (request.requesterId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to close this request.",
      });
    }

    request.isActive = false;
    request.status = "completed";
    await request.save();

    return res.status(200).json({
      success: true,
      message: "Blood request closed successfully",
      data: request,
    });
  } catch (error) {
    console.error("Close blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// DELETE BLOOD REQUEST (OWNER ONLY)
const deleteBloodRequest = async (req, res) => {
  try {
    const request = await BloodRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    if (request.requesterId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this request.",
      });
    }

    await Promise.all([
      BloodRequest.deleteOne({ _id: request._id }),
      AcceptRequest.deleteMany({
        requestId: request._id,
        status: { $ne: "completed" },
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Blood request deleted successfully",
    });
  } catch (error) {
    console.error("Delete blood request error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

export {
  bloodRequest,
  approveRespond,
  acceptBloodRequest,
  getAllRequestByStatus,
  rejectBloodRequest,
  getAllBloodRequest,
  getBloodRequest,
  getUserById,
  getHistory,
  getDonorsList,
  getBloodUnits,
  getMyRequests,
  closeBloodRequest,
  deleteBloodRequest
};

//if the donation completed by the user update the donationCount in user schema and also the latest donation date which 2 days ago from today// Also update the request status to completed
