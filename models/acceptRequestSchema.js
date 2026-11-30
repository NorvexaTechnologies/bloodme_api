import mongoose from "mongoose";

const acceptRequestSchema = new mongoose.Schema(
  {
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BloodRequest",
      required: true,
    },
    donorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      default: null,
    },
    status: { type: String, enum: ["approved", "completed"], default: "approved" },
  },
  { timestamps: true }
);


acceptRequestSchema.index({ donorId: 1, status: 1, updatedAt: -1 });
acceptRequestSchema.index({ donorId: 1, requestId: 1 });

const AcceptRequest = mongoose.model("AcceptRequest", acceptRequestSchema);
export default AcceptRequest;
