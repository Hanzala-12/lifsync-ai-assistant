import ipaddress
import logging
import socket
from urllib.parse import urlparse

import httpx
import requests

logger = logging.getLogger(__name__)

BLOCKED_RANGES = [
    ipaddress.ip_network('0.0.0.0/8'),
    ipaddress.ip_network('10.0.0.0/8'),
    ipaddress.ip_network('127.0.0.0/8'),
    ipaddress.ip_network('169.254.0.0/16'),
    ipaddress.ip_network('172.16.0.0/12'),
    ipaddress.ip_network('192.168.0.0/16'),
]

def assert_safe_url(url: str):
    try:
        hostname = urlparse(str(url)).hostname
        if not hostname:
            return
        ip = ipaddress.ip_address(socket.gethostbyname(hostname))
        if any(ip in network for network in BLOCKED_RANGES):
            raise ValueError("SSRF protection: Blocks access to internal IP ranges.")
    except socket.gaierror:
        pass
    except Exception as e:
        raise ValueError(f"SSRF URL validation failed: {e}") from e

_orig_httpx_send = httpx.AsyncClient.send
_orig_requests_send = requests.Session.send

async def _patched_httpx_send(self, request, *args, **kwargs):
    assert_safe_url(str(request.url))
    return await _orig_httpx_send(self, request, *args, **kwargs)

def _patched_requests_send(self, request, *args, **kwargs):
    assert_safe_url(str(request.url))
    return _orig_requests_send(self, request, *args, **kwargs)

httpx.AsyncClient.send = _patched_httpx_send
requests.Session.send = _patched_requests_send

logger.info("SSRF protections loaded and HTTP clients patched.")
