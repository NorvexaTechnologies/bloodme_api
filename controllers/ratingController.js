import Star from "../models/starSchema.js";
import { friendlyError } from "../utils/friendlyError.js";

const submitRating = async (req, res) => {
  try {
    const userId = req.user._id;
    const { stars, comment } = req.body || {};

    if (!stars) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    // Optional: one rating per user
    if (userId) {
      const existing = await Star.findOne({ userId });
      if (existing) {
        existing.stars = stars;
        existing.comment = comment;
        await existing.save();
        return res.status(200).json({
          success: true,
          message: "Rating updated",
          rating: existing,
        });
      }
    }

    const rating = new Star({ userId, stars, comment });
    await rating.save();
    return res.status(201).json({
      success: true,
      message: "Rating submitted",
      rating,
    });
  } catch (error) {
    console.error("Submit rating error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

// Get all ratings and average
const getRatings = async (req, res) => {
  try {
    const userId = req.user._id;

    // find rating of that specific user
    const rating = await Star.findOne({ userId });

    if (!rating) {
      return res.status(200).json({
        success: true,
        message: "No rating found for this user",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Rating fetched successfully",
      stars: rating.stars,
      comment: rating.comment,
    });
  } catch (error) {
    console.error("Get ratings error:", error);
    const { status, message } = friendlyError(error);
    return res.status(status).json({ success: false, message });
  }
};

export { submitRating, getRatings };
