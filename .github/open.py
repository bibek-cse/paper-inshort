# Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
"""Opens the encrypted code of the automation inside a workflow of this repository. The key exists only there.
python open.py          code.enc -> scripts/, tests/ ...
python open.py key      prints the public half of the key: with it code can be locked, not opened"""
import base64, hashlib, io, os, sys, tarfile
from pathlib import Path
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

key = lambda secret: X25519PrivateKey.from_private_bytes(hashlib.scrypt(secret.encode(), salt=b'paper-inshort|code|1', n=2 ** 15, r=8, p=1, maxmem=2 ** 26, dklen=32))
mix = lambda shared, a, b: HKDF(algorithm=hashes.SHA256(), length=32, salt=a + b, info=b'paper-inshort code').derive(shared)


def lock(data, public):
    """For the owner of the source: anybody may lock, only the workflows can open."""
    one = X25519PrivateKey.generate(); a, b = one.public_key().public_bytes_raw(), base64.b64decode(public); n = os.urandom(12)
    return b'PIS1' + a + n + ChaCha20Poly1305(mix(one.exchange(X25519PublicKey.from_public_bytes(b)), a, b)).encrypt(n, data, b'PIS1')


def unlock(box, secret):
    assert box[:4] == b'PIS1'; k = key(secret); a, n = box[4:36], box[36:48]
    return ChaCha20Poly1305(mix(k.exchange(X25519PublicKey.from_public_bytes(a)), a, k.public_key().public_bytes_raw())).decrypt(n, box[48:], b'PIS1')


if __name__ == '__main__':
    secret = os.environ.get('CODE_SECRET', '').strip(); root = Path(__file__).resolve().parents[1]
    if not secret: sys.exit('::error::The secret YT_CLIENT_SECRET is missing, so the code cannot be opened.')
    if sys.argv[1:] == ['key']: print('CODE_PUBLIC_KEY=' + base64.b64encode(key(secret).public_key().public_bytes_raw()).decode()); sys.exit()
    try: data = unlock((root / 'code.enc').read_bytes(), secret)
    except Exception: sys.exit('::error::code.enc was locked for another key. Run "Code key", then publish the code again.')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:xz') as t: t.extractall(root, filter='data')
    print('The code is open.')
