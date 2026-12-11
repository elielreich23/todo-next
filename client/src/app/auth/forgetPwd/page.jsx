"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "../../../contexts/UserContext";
import { api } from "../../../lib/api";
import { API_ENDPOINTS } from "../../../constants";
import AuthShell from "../../../components/auth/AuthShell";
import styles from "../auth.module.css";

function mapRequestError(err) {
  const message = err instanceof Error ? err.message : "An error occurred. Please try again.";
  if (message.includes("Too many requests") || message.includes("rate limit")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (message.includes("connect") || message.includes("Network")) {
    return "Cannot reach the server. Make sure the backend is running.";
  }
  return message;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const emailRef = useRef(null);
  const redirectTimerRef = useRef(null);
  const router = useRouter();
  const { isAuthenticated } = useUser();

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess(false);

    const trimmedEmail = email.trim();
    const inputEl = emailRef.current;
    if (!trimmedEmail || (inputEl && !inputEl.checkValidity())) {
      setEmailInvalid(true);
      setError("Enter a valid email address, such as you@example.com.");
      inputEl?.focus();
      return;
    }

    setEmailInvalid(false);
    setIsLoading(true);

    try {
      const data = await api(API_ENDPOINTS.AUTH.PASSWORD_RESET_REQUEST, {
        method: "POST",
        body: JSON.stringify({ email: trimmedEmail }),
      });

      if (!data?.success) {
        throw new Error(
          data?.message || data?.errors?.email?.[0] || "Failed to send reset email. Please try again."
        );
      }

      setSuccess(true);

      const nextPath =
        data.token && data.uid
          ? `/auth/forgetPwd_1?token=${encodeURIComponent(data.token)}&uid=${encodeURIComponent(data.uid)}`
          : "/auth/forgetPwd_1";

      redirectTimerRef.current = setTimeout(() => {
        router.push(nextPath);
      }, 1500);
    } catch (err) {
      setError(mapRequestError(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell
      headline="Reset your password"
      paragraph="Remember your password?"
      paragraphLink
      paragraphLinkHref="/auth/signin"
      paragraphLinkLabel="Sign in"
      formTitle="Forgot password"
      formSubtitle="Enter the email linked to your account. We will send you a reset link."
    >
      {error && (
        <div id="reset-email-error" className={styles.error} role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className={styles.success} role="status">
          If an account exists for that email, we sent reset instructions. Check your inbox.
        </div>
      )}

      <form className={styles.form} method="post" onSubmit={handleSubmit} noValidate>
        <div className={styles.inputGroup}>
          <label htmlFor="reset-email" className={styles.inputLabel}>
            Email address
          </label>
          <input
            ref={emailRef}
            id="reset-email"
            name="email"
            type="email"
            className={styles.input}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailInvalid) setEmailInvalid(false);
              if (error) setError("");
            }}
            required
            autoComplete="email"
            inputMode="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            aria-invalid={emailInvalid ? "true" : "false"}
            aria-describedby={emailInvalid ? "reset-email-error" : undefined}
            disabled={isLoading || success}
          />
        </div>

        <button
          type="submit"
          className={styles.primaryButton}
          disabled={isLoading || success}
        >
          {isLoading ? "Sending..." : success ? "Check your email" : "Send reset link"}
        </button>
      </form>

      <p className={styles.formFooter}>
        Need an account?{" "}
        <Link href="/auth/signup" className={styles.formFooterLink}>
          Sign up
        </Link>
      </p>
    </AuthShell>
  );
}
