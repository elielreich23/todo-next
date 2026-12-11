"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser } from "../../../contexts/UserContext";
import { api } from "../../../lib/api";
import { API_ENDPOINTS } from "../../../constants";
import AuthShell from "../../../components/auth/AuthShell";
import PasswordStrengthMeter from "../../../components/PasswordStrengthMeter";
import styles from "../auth.module.css";

function mapResetError(err) {
  const message = err instanceof Error ? err.message : "An error occurred. Please try again.";
  if (message.includes("Too many requests") || message.includes("rate limit")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (message.includes("Invalid") || message.includes("expired")) {
    return "This reset link is invalid or expired. Request a new link from the forgot password page.";
  }
  if (message.includes("connect") || message.includes("Network")) {
    return "Cannot reach the server. Make sure the backend is running.";
  }
  return message;
}

function ResetPasswordContent() {
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [invalidField, setInvalidField] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const passwordRef = useRef(null);
  const confirmRef = useRef(null);
  const redirectTimerRef = useRef(null);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useUser();

  const token = searchParams.get("token");
  const uid = searchParams.get("uid");
  const hasToken = Boolean(token && uid);
  const hasPartialLink = Boolean(token) !== Boolean(uid);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isAuthenticated, router]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  if (isAuthenticated) {
    return null;
  }

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setInvalidField("password");
      setError("Password must be at least 8 characters long.");
      passwordRef.current?.focus();
      return;
    }

    if (password !== passwordConfirm) {
      setInvalidField("confirm");
      setError("Passwords do not match.");
      confirmRef.current?.focus();
      return;
    }

    setInvalidField("");
    setIsLoading(true);

    try {
      const data = await api(API_ENDPOINTS.AUTH.PASSWORD_RESET, {
        method: "POST",
        body: JSON.stringify({
          token,
          uid,
          password,
          password_confirm: passwordConfirm,
        }),
      });

      if (!data?.success) {
        throw new Error(
          data?.message || data?.errors?.password?.[0] || "Failed to reset password. Please try again."
        );
      }

      setSuccess(true);
      redirectTimerRef.current = setTimeout(() => {
        router.push("/auth/signin");
      }, 2000);
    } catch (err) {
      setError(mapResetError(err));
    } finally {
      setIsLoading(false);
    }
  };

  if (hasPartialLink) {
    return (
      <AuthShell
        headline="Reset link invalid"
        paragraph="Back to"
        paragraphLink
        paragraphLinkHref="/auth/signin"
        paragraphLinkLabel="Sign in"
        formTitle="Invalid reset link"
        formSubtitle="This password reset link is incomplete. Request a new one to continue."
        showTerms={false}
      >
        <div className={styles.error} role="alert">
          The reset link is missing required parameters.
        </div>
        <Link href="/auth/forgetPwd" className={styles.primaryButton}>
          Request a new link
        </Link>
      </AuthShell>
    );
  }

  if (!hasToken) {
    return (
      <AuthShell
        headline="Check your email"
        paragraph="Did not receive it?"
        paragraphLink
        paragraphLinkHref="/auth/forgetPwd"
        paragraphLinkLabel="Try again"
        formTitle="Almost there"
        formSubtitle="We sent password reset instructions to your email if an account exists."
        showTerms={false}
      >
        <div className={styles.iconSuccess} aria-hidden="true">
          ✓
        </div>
        <p className={styles.hint}>
          Open the link in the email to choose a new password. Links expire after 24 hours.
        </p>
        <Link href="/auth/signin" className={styles.primaryButton}>
          Back to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      headline="New password"
      paragraph="Back to"
      paragraphLink
      paragraphLinkHref="/auth/signin"
      paragraphLinkLabel="Sign in"
      formTitle="Create new password"
      formSubtitle="Choose a strong password you have not used on Taskero before."
      showTerms={false}
    >
      {error && (
        <div id="reset-form-error" className={styles.error} role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className={styles.success} role="status">
          Password updated successfully. Redirecting you to sign in...
        </div>
      )}

      <form className={styles.form} method="post" onSubmit={handleResetPassword} noValidate>
        <div className={styles.inputGroup}>
          <label htmlFor="new-password" className={styles.inputLabel}>
            New password
          </label>
          <span id="password-hint" className={styles.fieldHint}>
            At least 8 characters. Avoid common words or personal info.
          </span>
          <div className={styles.passwordField}>
            <input
              ref={passwordRef}
              id="new-password"
              name="password"
              type={showPassword ? "text" : "password"}
              className={styles.input}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (invalidField === "password") setInvalidField("");
                if (error) setError("");
              }}
              placeholder="At least 8 characters"
              required
              minLength={8}
              autoComplete="new-password"
              enterKeyHint="next"
              aria-invalid={invalidField === "password" ? "true" : "false"}
              aria-describedby={
                invalidField === "password" ? "password-hint reset-form-error" : "password-hint"
              }
              disabled={isLoading || success}
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-pressed={showPassword}
              aria-label={showPassword ? "Hide new password" : "Show new password"}
              disabled={isLoading || success}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <PasswordStrengthMeter password={password} minScore={2} />
        </div>

        <div className={styles.inputGroup}>
          <label htmlFor="confirm-password" className={styles.inputLabel}>
            Confirm password
          </label>
          <div className={styles.passwordField}>
            <input
              ref={confirmRef}
              id="confirm-password"
              name="password_confirm"
              type={showConfirmPassword ? "text" : "password"}
              className={styles.input}
              value={passwordConfirm}
              onChange={(e) => {
                setPasswordConfirm(e.target.value);
                if (invalidField === "confirm") setInvalidField("");
                if (error) setError("");
              }}
              placeholder="Re-enter your password"
              required
              minLength={8}
              autoComplete="new-password"
              enterKeyHint="done"
              aria-invalid={invalidField === "confirm" ? "true" : "false"}
              aria-describedby={invalidField === "confirm" ? "reset-form-error" : undefined}
              disabled={isLoading || success}
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-pressed={showConfirmPassword}
              aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              disabled={isLoading || success}
            >
              {showConfirmPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className={styles.primaryButton}
          disabled={isLoading || success}
        >
          {isLoading ? "Saving..." : success ? "Saved" : "Update password"}
        </button>
      </form>

      <p className={styles.formFooter}>
        Link expired?{" "}
        <Link href="/auth/forgetPwd" className={styles.formFooterLink}>
          Request a new one
        </Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container} style={{ alignItems: "center", justifyContent: "center", color: "#fff" }}>
          Loading...
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
