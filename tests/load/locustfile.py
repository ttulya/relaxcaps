"""Read-only workload. Run only against the isolated RelaxCaps test server."""
import os
import random
from locust import HttpUser, task, between


class RelaxCapsUser(HttpUser):
    wait_time = between(0.25, 0.75)

    def on_start(self):
        self.client.headers['Cookie'] = os.environ.get('RELAXCAPS_LOAD_COOKIE', '')

    @task(4)
    def quote(self):
        self.client.get(f'/api/quote?duration={random.randint(1, 24)}', name='/api/quote')

    @task(3)
    def availability(self):
        self.client.get('/api/availability?date=2035-05-20&time=12:00&duration=2', name='/api/availability')

    @task(2)
    def bookings(self):
        self.client.get('/api/bookings', name='/api/bookings (authenticated)')

    @task(1)
    def support(self):
        self.client.get('/api/support/thread', name='/api/support/thread (authenticated)')

    @task(1)
    def page(self):
        self.client.get('/capsule.html', name='/capsule.html (HTML only)')
