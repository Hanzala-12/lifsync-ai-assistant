from slowapi import Limiter
from slowapi.util import get_remote_address

# Shared limiter instance used by routers for endpoint-level throttling.
limiter = Limiter(key_func=get_remote_address)
