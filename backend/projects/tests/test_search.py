from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from projects.models import Project, Task, TaskComment


class TestGlobalSearchAPI(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            full_name="Alice Smith",
            password="SecurePass123!",
        )
        self.other = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            full_name="Bob Jones",
            password="SecurePass123!",
        )
        self.client.force_authenticate(user=self.user)

        self.project = Project.objects.create(
            name="Mobile Launch",
            description="Q4 iOS and Android release",
            owner=self.user,
        )
        self.other_project = Project.objects.create(
            name="Secret Project",
            description="Hidden from alice",
            owner=self.other,
        )

        now = timezone.now()
        self.t1 = Task.objects.create(
            title="Fix auth redirect bug",
            description="Handle oauth callback edge cases",
            priority="high",
            status="todo",
            category="backend",
            due_date=now + timedelta(days=2),
            project=self.project,
            owner=self.user,
        )
        self.t2 = Task.objects.create(
            title="Polish Kanban board",
            description="Dark mode contrast improvements",
            priority="medium",
            status="in_progress",
            category="frontend",
            due_date=now + timedelta(days=10),
            project=self.project,
            owner=self.user,
        )
        Task.objects.create(
            title="Bob private auth task",
            project=self.other_project,
            owner=self.other,
        )
        TaskComment.objects.create(
            task=self.t1,
            author=self.user,
            text="Verified redirect URI in staging",
        )

    def test_boolean_and_phrase_search_across_entities(self):
        res = self.client.get("/api/search/", {"q": '"auth redirect" -contrast'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        titles = [item["title"] for item in res.data["results"]]
        self.assertIn("Fix auth redirect bug", titles)
        self.assertNotIn("Polish Kanban board", titles)
        self.assertNotIn("Bob private auth task", titles)

    def test_or_operator_and_inline_filters(self):
        res = self.client.get("/api/search/", {"q": "redirect OR Kanban tag:frontend"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        titles = [item["title"] for item in res.data["results"]]
        self.assertEqual(titles, ["Polish Kanban board"])

    def test_comment_and_date_filters(self):
        res = self.client.get("/api/search/", {"q": "staging", "type": "comments"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["counts"]["comments"], 1)
        self.assertEqual(res.data["results"][0]["type"], "comment")

        cutoff = (timezone.now() + timedelta(days=5)).date().isoformat()
        due_res = self.client.get("/api/search/", {"type": "tasks", "due_before": cutoff})
        self.assertEqual(due_res.status_code, status.HTTP_200_OK)
        self.assertEqual([r["title"] for r in due_res.data["results"]], ["Fix auth redirect bug"])

    def test_suggestions_endpoint(self):
        res = self.client.get("/api/search/suggestions/", {"q": "Mobile"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        values = [s["value"] for s in res.data["suggestions"]]
        self.assertIn("Mobile Launch", values)
