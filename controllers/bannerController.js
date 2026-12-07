import Banner from "../models/bannerSchema.js";
import cloudinary from "../utils/cloudinary.js";
import { friendlyError } from "../utils/friendlyError.js";

// Helper function to sanitize filename
const sanitizeFileName = (filename) => {
  // Remove special characters and spaces, replace with hyphens
  return filename
    .replace(/[^\w\s.-]/g, "") // Remove special chars except word chars, spaces, dots, hyphens
    .replace(/\s+/g, "-") // Replace spaces with hyphens
    .replace(/--+/g, "-") // Replace multiple hyphens with single
    .toLowerCase(); // Convert to lowercase
};

// CREATE
const createBanner = async (req, res) => {
  try {
    const { AdTitle, startDate, endDate, isActive } = req.body;

    // ✅ Date Validation: Allow from today onwards
    const now = new Date();
    now.setHours(0, 0, 0, 0); // Start of today

    const bannerStartDate = new Date(startDate + "T00:00:00");
    if (bannerStartDate < now) {
      return res.status(400).json({
        success: false,
        message: "Banners can only be scheduled from today onwards.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    // ✅ Sanitize the filename
    const originalName = req.file.originalname;
    const sanitizedName = sanitizeFileName(originalName);
    const fileName = `${Date.now()}-${sanitizedName}`;

    // ✅ Upload to Cloudinary
    const uploadPromise = new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: "banners",
          public_id: `${Date.now()}-${sanitizedName.split(".")[0]}`,
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(req.file.buffer);
    });

    const result = await uploadPromise;

    const newBanner = new Banner({
      AdTitle,
      AdImageUrl: result.secure_url,
      startDate,
      endDate,
      isActive,
    });

    await newBanner.save();
    return res.status(201).json({
      success: true,
      message: "Banner created successfully",
      msg: "Banner created successfully",
      data: newBanner,
    });
  } catch (error) {
    console.error("Create banner error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// UPDATE
const updateBanner = async (req, res) => {
  try {
    const id = req.params.id;
    const banner = await Banner.findById(id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found.",
      });
    }

    let updatedFields = { ...req.body };

    // ✅ Date Validation: Allow from today onwards (if startDate is being updated)
    if (req.body.startDate) {
      const now = new Date();
      now.setHours(0, 0, 0, 0);

      const bannerStartDate = new Date(req.body.startDate + "T00:00:00");
      if (bannerStartDate < now) {
        return res.status(400).json({
          success: false,
          message: "Banners can only be scheduled from today onwards.",
        });
      }
    }

    if (req.file) {
      // ✅ Sanitize the filename
      const originalName = req.file.originalname;
      const sanitizedName = sanitizeFileName(originalName);
      const fileName = `${Date.now()}-${sanitizedName}`;

      // ✅ Upload to Cloudinary
      const uploadPromise = new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: "banners",
            public_id: `${Date.now()}-${sanitizedName.split(".")[0]}`,
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        uploadStream.end(req.file.buffer);
      });

      const result = await uploadPromise;
      updatedFields.AdImageUrl = result.secure_url;

      // Delete old image
      if (banner.AdImageUrl) {
        try {
          // Extract public_id from cloudinary URL
          // Example: https://res.cloudinary.com/cloud_name/image/upload/v12345/banners/filename.jpg
          const urlParts = banner.AdImageUrl.split("/");
          const fileNameWithExt = urlParts[urlParts.length - 1];
          const fileName = fileNameWithExt.split(".")[0];
          const publicId = `banners/${fileName}`;

          await cloudinary.uploader.destroy(publicId);
        } catch (deleteErr) {
          console.error("Error deleting old image:", deleteErr);
        }
      }
    }

    const updatedBanner = await Banner.findByIdAndUpdate(id, updatedFields, {
      new: true,
    });
    return res.status(200).json({
      success: true,
      message: "Banner updated successfully",
      msg: "Banner updated successfully",
      data: updatedBanner,
    });
  } catch (error) {
    console.error("Update banner error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// FETCH ALL WITH PAGINATION
const fetchAllBanners = async (req, res) => {
  try {
    // ----- 1. Safe pagination -----
    const page = Math.max(parseInt(req.query.page) || 1, 1);  // at least 1
    const limit = Math.max(parseInt(req.query.limit) || 10, 1); // at least 1
    const skip = (page - 1) * limit;

    // ----- 2. AUTO-EXPIRE BANNERS -----
    const now = new Date();

    // Expire banners that are past endDate and still active
    await Banner.updateMany(
      { endDate: { $lt: now }, isActive: true },
      { $set: { isActive: false } }
    );

    // ----- 3. Build query filter -----
    // When `all=true` (admin panel), return every banner regardless of status.
    // Otherwise (user-facing app), return only active banners.
    const showAll = req.query.all === "true";
    const filter = showAll ? {} : { isActive: true };

    // ----- 4. Fetch banners -----
    const banners = await Banner.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    // ----- 5. Total count for pagination -----
    const totalItems = await Banner.countDocuments(filter);
    const totalPages = Math.ceil(totalItems / limit);

    // ----- 6. Respond to client -----
    return res.status(200).json({
      success: true,
      message: "Banners fetched successfully",
      msg: "Banners fetched successfully",
      data: banners,
      page,
      totalPages,
      totalItems,
    });
  } catch (error) {
    console.error("Fetch banners error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};


const getEachBanner = async (req, res) => {
  try {
    const id = req.params.id;
    const banner = await Banner.findById(id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Banner fetched successfully",
      msg: "Banner fetched successfully",
      data: banner,
    });
  } catch (error) {
    console.error("Get banner error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

const deleteBanner = async (req, res) => {
  try {
    const id = req.params.id;
    const banner = await Banner.findByIdAndDelete(id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Banner deleted successfully",
      msg: "banner deleted successfully",
    });
  } catch (error) {
    console.error("Delete banner error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

export { createBanner, fetchAllBanners, updateBanner, getEachBanner, deleteBanner };
