#!/usr/bin/env python3
"""Private first launch for an installed personal build. Never embed secrets into the app."""
import argparse
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import time
import uuid

PROVIDERS = ("openai", "anthropic")
BASE = Path.home() / "Library/Application Support/Neko/Mika"
SYSTEM = {"HOME": str(Path.home()), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}
if "DEVELOPER_DIR" in os.environ:
    SYSTEM["DEVELOPER_DIR"] = os.environ["DEVELOPER_DIR"]


def private_text(path, limit):
    if not path.is_absolute():
        raise ValueError("La ruta debe ser absoluta.")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        if not (stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid()
                and stat.S_IMODE(info.st_mode) == 0o600 and info.st_nlink == 1
                and 0 < info.st_size <= limit):
            raise ValueError("El archivo de Mika necesita permisos 0600 y debe pertenecer a tu cuenta.")
        value = os.read(fd, limit + 1)
        if len(value) != info.st_size:
            raise ValueError("El archivo de Mika cambió durante la lectura.")
        return value.decode("utf-8").strip()
    finally:
        os.close(fd)


def accounts():
    try:
        folder = BASE.lstat()
        if not (stat.S_ISDIR(folder.st_mode) and folder.st_uid == os.geteuid()
                and stat.S_IMODE(folder.st_mode) == 0o700):
            raise ValueError("La carpeta de Mika necesita permisos 0700 y debe pertenecer a tu cuenta.")
        files = json.loads(private_text(BASE / "accounts.json", 4096))
    except FileNotFoundError:
        return {}
    if not isinstance(files, dict):
        raise ValueError("Ajustes de Mika no válidos.")
    return files


def keys():
    result = {}
    config = accounts()
    for provider in PROVIDERS:
        name = provider.upper() + "_API_KEY"
        value = os.getenv("NEKO_" + name) or os.getenv(name)
        file = config.get(provider)
        if not value and file == "keychain":
            lookup = subprocess.run(
                ["/usr/bin/security", "find-generic-password", "-s", "local.neko.jkanime.Mika",
                 "-a", provider, "-w"], env=SYSTEM, capture_output=True, timeout=60)
            if lookup.returncode:
                raise ValueError("El llavero del Mac no permitió acceder a Mika.")
            value = lookup.stdout.decode("utf-8").strip()
        elif not value and isinstance(file, str) and file:
            value = private_text(Path(file), 1024)
        if not value:
            continue
        value = value.strip()
        if (not re.fullmatch(r"sk-[a-zA-Z0-9_-]{36,500}", value)
                or value.startswith(("sk-admin-", "sk-ant-admin", "sk-ant-oat"))
                or value.startswith("sk-ant-") != (provider == "anthropic")):
            raise ValueError("Formato no válido para " + provider + ".")
        result[provider] = value
    if not result:
        raise ValueError("Conecta Mika en el Mac o configura las variables de entorno de los proveedores.")
    return result


def run(*args, extra=None, optional=False):
    process = subprocess.run(["/usr/bin/xcrun", *args], env={**SYSTEM, **(extra or {})},
                             capture_output=True, timeout=40)
    if not optional and process.returncode:
        raise ValueError("Comprueba que Xcode detecta el equipo, que está desbloqueado y que instalaste Neko.")
    return process


def provision(identifier, bundle, simulator):
    # Sólo variables del proceso hijo. No se pasan claves en argv ni se escriben archivos con ellas.
    prefix = ("SIMCTL_CHILD_" if simulator else "DEVICECTL_CHILD_") + "NEKO_PHONE_"
    token = str(uuid.uuid4()).upper()
    name = "neko-" + token + ".json"
    credentials = keys()
    extra = {prefix + provider.upper() + "_KEY": value for provider, value in credentials.items()}
    extra[prefix + "RECEIPT"] = token
    with tempfile.TemporaryDirectory() as temp:
        if simulator:
            base = run("simctl", "get_app_container", identifier, bundle, "data")
            receipt = Path(base.stdout.decode("utf-8").strip()) / "tmp" / name
            run("simctl", "launch", "--terminate-running-process", identifier, bundle, extra=extra)
        else:
            receipt = Path(temp) / name
            run("devicectl", "device", "process", "launch", "--device", identifier,
                "--terminate-existing", bundle, extra=extra)
        deadline = time.monotonic() + 24
        while time.monotonic() < deadline:
            time.sleep(0.4)
            if not simulator:
                copy = run("devicectl", "device", "copy", "from", "--device", identifier,
                           "--domain-type", "appDataContainer", "--domain-identifier", bundle,
                           "--source", "tmp/" + name, "--destination", str(receipt), optional=True)
                if copy.returncode:
                    continue
            if receipt.is_file() and not receipt.is_symlink() and receipt.stat().st_size <= 200:
                received = json.loads(receipt.read_text(encoding="utf-8"))
                receipt.unlink()
                if not isinstance(received, list) or set(received) != set(credentials):
                    raise ValueError("Neko conservó las cuentas anteriores. Desbloquea el iPhone y revisa las claves en Preferencias.")
                return sorted(credentials)
        raise ValueError("No se recibió confirmación del llavero. Comprueba el perfil principal en Neko.")


def main():
    parser = argparse.ArgumentParser(description="Prepara Mika en el perfil principal de tu Neko personal. "
                                      "Las consultas aptas usarán tus cuentas y pueden generar cargos.")
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--device", metavar="UDID")
    target.add_argument("--simulator", metavar="UDID")
    parser.add_argument("--bundle", default="local.neko.iphone", help="Identificador de tu compilación de Neko")
    args = parser.parse_args()
    identifier = args.device or args.simulator
    if not re.fullmatch(r"[a-fA-F0-9-]{20,48}", identifier):
        parser.error("Utiliza el identificador exacto del dispositivo.")
    if not re.fullmatch(r"[a-zA-Z0-9-]+(?:[.][a-zA-Z0-9-]+)+", args.bundle):
        parser.error("Identificador de app no válido.")
    try:
        saved = provision(identifier, args.bundle, bool(args.simulator))
    except (OSError, subprocess.SubprocessError, UnicodeError, json.JSONDecodeError):
        parser.error("No pude preparar esta instalación. Revisa Xcode, las cuentas y los permisos de tu equipo.")
    except ValueError as error:
        parser.error(str(error))
    print("Mika está conectada en el perfil principal.", ", ".join(saved))


if __name__ == "__main__":
    main()
