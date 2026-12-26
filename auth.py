import base64,json,os,time
from urllib.parse import urlparse
from urllib.request import urlopen
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from rates import ssl_context

_jwks=None
_jwks_at=0

def auth_base():
    return (os.environ.get('NEON_AUTH_BASE_URL') or '').rstrip('/')

def auth_origin():
    parsed=urlparse(auth_base())
    if not parsed.scheme or not parsed.netloc:
        return ''
    return parsed.scheme+'://'+parsed.netloc

def jwks_url():
    return os.environ.get('NEON_AUTH_JWKS_URL') or (auth_base()+'/.well-known/jwks.json' if auth_base() else '')

def load_jwks():
    global _jwks,_jwks_at
    if _jwks and time.time()-_jwks_at<300:
        return _jwks
    url=jwks_url()
    if not url:
        raise RuntimeError('Neon Auth is not configured.')
    with urlopen(url,timeout=12,context=ssl_context()) as res:
        _jwks=json.loads(res.read().decode())
    _jwks_at=time.time()
    return _jwks

def signing_key(token):
    kid=jwt.get_unverified_header(token).get('kid')
    for key in load_jwks().get('keys') or []:
        if key.get('kid')==kid and key.get('x'):
            raw=key['x']+'='*((4-len(key['x'])%4)%4)
            return Ed25519PublicKey.from_public_bytes(base64.urlsafe_b64decode(raw))
    raise ValueError('Sign in again.')

def user_from_token(token):
    origin=auth_origin()
    if not origin:
        raise RuntimeError('Neon Auth is not configured.')
    payload=jwt.decode(token,key=signing_key(token),algorithms=['EdDSA'],issuer=origin,audience=origin)
    user=payload.get('sub') or payload.get('id')
    if not user:
        raise ValueError('Sign in again.')
    return str(user)

def bearer_user(handler):
    header=handler.headers.get('Authorization') or ''
    if not header.startswith('Bearer '):
        return None
    token=header[7:].strip()
    if not token:
        return None
    return user_from_token(token)
