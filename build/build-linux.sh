#!/bin/bash
set -euo pipefail

# Build Oahu for Linux: the Goo desktop app (Oahu) and oahu-cli.
# Usage: ./build-linux.sh [--configuration Release|Debug] [--runtime linux-x64|linux-arm64] [--output ./artifacts]
#
# The desktop app needs Goo's native libraries, which exist for linux-x64
# only (Wayland). For linux-arm64 the tarball carries oahu-cli alone.

APP_NAME="Oahu"

CONFIGURATION="Release"
RUNTIME=""
OUTPUT_DIR="./artifacts"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC_DIR="$REPO_ROOT/src"
PROJECT="$SRC_DIR/Oahu.App/Oahu.App.gsproj"
CLI_PROJECT="$SRC_DIR/Oahu.Cli/Oahu.Cli.gsproj"

# Parse arguments
while [[ $# -gt 0 ]]; do
  case "$1" in
    --configuration)    CONFIGURATION="$2"; shift 2 ;;
    --runtime)          RUNTIME="$2"; shift 2 ;;
    --output)           OUTPUT_DIR="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

# Auto-detect runtime if not specified
if [[ -z "$RUNTIME" ]]; then
  ARCH="$(uname -m)"
  if [[ "$ARCH" == "aarch64" || "$ARCH" == "arm64" ]]; then
    RUNTIME="linux-arm64"
  else
    RUNTIME="linux-x64"
  fi
fi

# Goo ships native libraries for linux-x64 only.
WITH_GUI="true"
if [[ "$RUNTIME" != "linux-x64" ]]; then
  WITH_GUI="false"
fi

echo "=== Oahu Linux Build ==="
echo "Configuration: $CONFIGURATION"
echo "Runtime:       $RUNTIME"
echo "Output:        $OUTPUT_DIR"
echo "Desktop app:   $WITH_GUI"

# Resolve version from Nerdbank.GitVersioning
dotnet tool restore
APP_VERSION=""
if dotnet nbgv get-version -v SimpleVersion --project "$SRC_DIR/Oahu.App" &> /dev/null; then
  APP_VERSION=$(dotnet nbgv get-version -v SimpleVersion --project "$SRC_DIR/Oahu.App")
else
  # Fallback: read base version from version.json
  APP_VERSION=$(grep '"version"' "$REPO_ROOT/version.json" | head -1 | sed 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1.0/')
fi
echo "Version:       $APP_VERSION"
echo ""

# Clean output
rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR"

PUBLISH_DIR="$OUTPUT_DIR/publish"

# Publish (Native AOT, self-contained)
if [[ "$WITH_GUI" == "true" ]]; then
  echo "==> Publishing..."
  dotnet publish "$PROJECT" \
    --configuration "$CONFIGURATION" \
    --runtime "$RUNTIME" \
    --self-contained true \
    --output "$PUBLISH_DIR"
else
  echo "==> Skipping the desktop app (no Goo native libraries for $RUNTIME)"
fi

# Publish oahu-cli into the same folder so it ships alongside the GUI.
# Both are Native AOT executables (PublishAot in their projects); they share
# only native libraries such as libe_sqlite3, which are byte-identical.
echo "==> Publishing oahu-cli..."
dotnet publish "$CLI_PROJECT" \
  --configuration "$CONFIGURATION" \
  --runtime "$RUNTIME" \
  --self-contained true \
  --output "$PUBLISH_DIR"

echo "  Published to: $PUBLISH_DIR"

# Drop debug symbols (.dSYM/.pdb/.dbg) and doc XML: Native AOT binaries don't need them.
find "$PUBLISH_DIR" -maxdepth 1 \( -name '*.dSYM' -o -name '*.pdb' -o -name '*.dbg' -o -name '*.xml' \) -exec rm -rf {} +

# Make the executables actually executable
if [[ -f "$PUBLISH_DIR/$APP_NAME" ]]; then
  chmod +x "$PUBLISH_DIR/$APP_NAME"
fi
if [[ -f "$PUBLISH_DIR/oahu-cli" ]]; then
  chmod +x "$PUBLISH_DIR/oahu-cli"
fi

# Create a tarball
TARBALL_NAME="${APP_NAME}-${APP_VERSION}-${RUNTIME}.tar.gz"
TARBALL_PATH="$OUTPUT_DIR/$TARBALL_NAME"

echo "==> Creating tarball..."
tar -czf "$TARBALL_PATH" -C "$PUBLISH_DIR" .

echo "  Tarball: $TARBALL_PATH"

# Clean up publish directory
rm -rf "$PUBLISH_DIR"

echo ""
echo "=== Build complete ==="
echo "Artifacts:"
echo "  Tarball: $TARBALL_PATH"
