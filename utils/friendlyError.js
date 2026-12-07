const DUPLICATE_FIELD_LABELS = {
  email: "email address",
  phoneNumber: "phone number",
  licenseNo: "license number",
};

const NODEMAILER_ERROR_CODES = new Set([
  "EAUTH",
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
]);

/**
 * Convert raw database, auth, mailer, and runtime errors into safe user-facing HTTP responses.
 * Never exposes stack traces, DB error strings, or internal details.
 */
export function friendlyError(error) {
  if (!error) {
    return {
      status: 500,
      message: "Something went wrong on our side. Please try again.",
    };
  }

  if (error.code === 11000) {
    const rawField = error.keyPattern
      ? Object.keys(error.keyPattern)[0]
      : error.keyValue
        ? Object.keys(error.keyValue)[0]
        : "";
    const label = DUPLICATE_FIELD_LABELS[rawField] || "details";
    return {
      status: 409,
      message: `This ${label} is already registered. Please log in or use a different one.`,
    };
  }

  if (error.name === "ValidationError") {
    const firstError = error.errors
      ? Object.values(error.errors)[0]
      : null;
    const message =
      firstError?.message ||
      "Please check the details you entered and try again.";
    return {
      status: 400,
      message,
    };
  }

  if (error.name === "CastError") {
    return {
      status: 400,
      message: "Some of the information sent is invalid. Please try again.",
    };
  }

  if (error.name === "TokenExpiredError") {
    return {
      status: 401,
      message: "Your session has expired. Please log in again.",
    };
  }

  if (error.name === "JsonWebTokenError") {
    return {
      status: 401,
      message: "Please log in again to continue.",
    };
  }

  if (NODEMAILER_ERROR_CODES.has(error.code)) {
    return {
      status: 503,
      message:
        "We could not send the email right now. Please try again in a few minutes.",
    };
  }

  if (error.name === "MongoServerSelectionError") {
    return {
      status: 503,
      message: "Service is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    status: 500,
    message: "Something went wrong on our side. Please try again.",
  };
}

export default friendlyError;
