try:
    from pywebpush import webpush
    import os
    
    # Check if 'vapid' command is available via subprocess, or use library
    # The library itself doesn't expose a simple 'generate_keys' function easily in old versions without CLI.
    # But usually 'vapid --gen' works if installed.
    
    # Alternative: Use cryptography/ecdsa to generate P-256 keys.
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    import base64

    def int_to_bytes(i, length):
        return i.to_bytes(length, byteorder='big')

    def base64url_encode(data):
        return base64.urlsafe_b64encode(data).rstrip(b'=').decode('utf-8')

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    # Get private key bytes (integer)
    private_value = private_key.private_numbers().private_value
    private_bytes = int_to_bytes(private_value, 32)
    private_b64 = base64url_encode(private_bytes)

    # Get public key bytes (0x04 + x + y)
    public_numbers = public_key.public_numbers()
    x = int_to_bytes(public_numbers.x, 32)
    y = int_to_bytes(public_numbers.y, 32)
    public_bytes = b'\x04' + x + y
    public_b64 = base64url_encode(public_bytes)

    print("\n--- NEW VAPID KEYS ---")
    print(f"VAPID_PUBLIC_KEY={public_b64}")
    print(f"VAPID_PRIVATE_KEY={private_b64}")
    print(f"VAPID_CLAIMS_EMAIL=mailto:user@example.com")
    print("----------------------\n")

except ImportError:
    print("Error: 'cryptography' library not found. Please install it: pip install cryptography")
except Exception as e:
    print(f"Error: {e}")
