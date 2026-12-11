import re
from urllib.parse import parse_qs, urlparse

from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User, UserSession


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    FRONTEND_URL="https://taskero.example",
    PASSWORD_RESET_DEBUG_TOKENS=False,
)
class TestPasswordResetFlow(APITestCase):
    def setUp(self):
        cache.clear()
        self.email = "janedoe@gmail.com"
        self.old_password = "SecurePass123!"
        self.new_password = "BrandNew-Passphrase-47!"
        self.user = User.objects.create_user(
            username="janedoe",
            email=self.email,
            full_name="Jane Doe",
            password=self.old_password,
        )

    def tearDown(self):
        cache.clear()

    def _request_reset(self, email=None):
        return self.client.post(
            "/api/auth/password/reset/request/",
            {"email": email or self.email},
            format="json",
        )

    def _token_and_uid_from_email(self):
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"https://taskero\.example/auth/forgetPwd_1\?\S+", mail.outbox[0].body)
        self.assertIsNotNone(match)
        query = parse_qs(urlparse(match.group(0)).query)
        return query["token"][0], query["uid"][0]

    def test_unknown_email_does_not_reveal_account_or_send_mail(self):
        response = self._request_reset("missing@example.com")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIsNone(response.data.get("token"))
        self.assertEqual(len(mail.outbox), 0)

    def test_reset_request_accepts_gmail_alias_and_encodes_link(self):
        response = self._request_reset("jane.doe+reset@gmail.com")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIsNone(response.data.get("token"))
        self.assertEqual(mail.outbox[0].to, [self.email])
        token, uid = self._token_and_uid_from_email()
        self.assertTrue(token)
        self.assertTrue(uid)

    def test_reset_rejects_invalid_token(self):
        self._request_reset()
        _, uid = self._token_and_uid_from_email()
        response = self.client.post(
            "/api/auth/password/reset/",
            {
                "token": "not-a-real-token",
                "uid": uid,
                "password": self.new_password,
                "password_confirm": self.new_password,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])

    def test_reset_rejects_weak_password(self):
        self._request_reset()
        token, uid = self._token_and_uid_from_email()
        response = self.client.post(
            "/api/auth/password/reset/",
            {
                "token": token,
                "uid": uid,
                "password": "password",
                "password_confirm": "password",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.old_password))

    def test_reset_updates_password_revokes_sessions_and_allows_signin(self):
        UserSession.objects.create(user=self.user, device_name="Laptop", is_current=True)
        self._request_reset()
        token, uid = self._token_and_uid_from_email()

        response = self.client.post(
            "/api/auth/password/reset/",
            {
                "token": token,
                "uid": uid,
                "password": self.new_password,
                "password_confirm": self.new_password,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.new_password))
        self.assertFalse(self.user.check_password(self.old_password))
        self.assertEqual(UserSession.objects.filter(user=self.user, revoked=False).count(), 0)

        old_login = self.client.post(
            "/api/auth/signin/",
            {"email": self.email, "password": self.old_password},
            format="json",
        )
        self.assertEqual(old_login.status_code, status.HTTP_400_BAD_REQUEST)

        new_login = self.client.post(
            "/api/auth/signin/",
            {"email": self.email, "password": self.new_password},
            format="json",
        )
        self.assertEqual(new_login.status_code, status.HTTP_200_OK)
        self.assertTrue(new_login.data["success"])

        reused = self.client.post(
            "/api/auth/password/reset/",
            {
                "token": token,
                "uid": uid,
                "password": "Another-Passphrase-88!",
                "password_confirm": "Another-Passphrase-88!",
            },
            format="json",
        )
        self.assertEqual(reused.status_code, status.HTTP_400_BAD_REQUEST)

    def test_check_password_strength_is_public(self):
        response = self.client.post(
            "/api/auth/password/check-strength/",
            {"password": self.new_password, "user_inputs": ["jane"]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("score", response.data["strength"])
