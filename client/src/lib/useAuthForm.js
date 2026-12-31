import { useEffect, useState } from "react";
import api from "./api.js";

// What the two sign-in forms share (components/auth/AuthForm.jsx for
// merchants, pages/store/CustomerAuthForm.jsx for shoppers): the fields,
// their errors, "Forgot password?" and sending.
//   initial       — the fields, empty
//   initialErrors — an error to open with ({ general })
//   emailKey      — where this browser keeps the last email used (send saves it)
//   check(field, value, formData, mode) — what's wrong with a field, or ""
//   fields(mode)  — the fields to check before sending
//   send(mode, formData) — signs in or up; throws what the server said
export const checkEmail = (value) => {
  if (!value.trim()) return "Email is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Enter a valid email address";
  return "";
};
export const checkPassword = (value) => {
  if (!value) return "Password is required";
  if (value.length < 8) return "Password must be at least 8 characters";
  return "";
};

export default function useAuthForm({ initialMode, initial, initialErrors = {}, emailKey, check, fields, send }) {
  const [authMode, setAuthMode] = useState(initialMode);
  const [formData, setFormData] = useState(initial);
  const [errors, setErrors] = useState(initialErrors);
  const [touched, setTouched] = useState({});
  // Passwords being shown (the eye), by field: stays as they go between screens
  const [shown, setShown] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    const savedEmail = localStorage.getItem(emailKey);
    if (savedEmail && authMode === "login") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- filled in each time Login opens
      setFormData((prev) => ({ ...prev, email: savedEmail }));
    }
  }, [authMode, emailKey]);

  const toggleShown = (field) => setShown((prev) => ({ ...prev, [field]: !prev[field] }));

  const wrongWith = (field, value) => check(field, value, formData, authMode) || undefined;

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) setErrors((prev) => ({ ...prev, [field]: wrongWith(field, value) }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: wrongWith(field, formData[field]) }));
  };

  const allGood = () => {
    const found = {};
    fields(authMode).forEach((field) => {
      const wrong = wrongWith(field, formData[field]);
      if (wrong) found[field] = wrong;
    });
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const sendResetLink = async () => {
    if (!formData.email.trim()) {
      setErrors({ email: "Email is required" });
      return;
    }
    setIsLoading(true);
    try {
      await api.post("/auth/forgot-password", { email: formData.email });
      setSuccessMessage("If that email is registered, a reset link has been sent.");
    } catch {
      setErrors({ general: "Something went wrong. Please try again." });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSuccessMessage("");
    setErrors((prev) => ({ ...prev, general: undefined }));
    if (authMode === "reset") return sendResetLink();
    if (!allGood()) return;

    setIsLoading(true);
    try {
      await send(authMode, formData);
    } catch (err) {
      setErrors({
        general: err.response?.data?.message || "Something went wrong. Please try again.",
        unverified: err.response?.data?.code === "EMAIL_NOT_VERIFIED",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return {
    authMode, setAuthMode, formData, setFormData, errors, setErrors, setTouched,
    shown, toggleShown, isLoading, successMessage, handleChange, handleBlur, handleSubmit,
  };
}
