# typed: false
# frozen_string_literal: true

class Oahu < Formula
  desc "Standalone Audible downloader and decrypter"
  homepage "https://github.com/DavidObando/Oahu"
  version "1.1.44"
  license "GPL-3.0-only"

  on_macos do
    on_arm do
      url "https://github.com/DavidObando/Oahu/releases/download/v#{version}/Oahu-#{version}-osx-arm64.tar.gz"
      sha256 "ba9a547bda7ed47b0a48d97649ee747a50192c49c0ee4e63297352ba49269228"
    end
    on_intel do
      url "https://github.com/DavidObando/Oahu/releases/download/v#{version}/Oahu-#{version}-osx-x64.tar.gz"
      sha256 "5c224265d51ad65ad9a27acf00734ee11732bd47c1230f9d6852e8b6b7c73967"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/DavidObando/Oahu/releases/download/v#{version}/Oahu-#{version}-linux-arm64.tar.gz"
      sha256 "ef166a7b6580583a8bd56c0cd66467c6124cf964f08143c44f4616cbcdfd9626"
    end
    on_intel do
      url "https://github.com/DavidObando/Oahu/releases/download/v#{version}/Oahu-#{version}-linux-x64.tar.gz"
      sha256 "b46d9ca51778d1335404f587ea9df5d3978d3e4282beec6dc895e0013aec6517"
    end
  end

  def install
    libexec.install Dir["*"]
    # The Goo desktop app ships for Apple silicon and Linux x64 only; the
    # Intel Mac and Linux ARM64 tarballs carry oahu-cli alone.
    if (libexec/"Oahu").exist?
      chmod 0755, libexec/"Oahu"
      bin.write_exec_script libexec/"Oahu"
    end
    chmod 0755, libexec/"oahu-cli"
    bin.write_exec_script libexec/"oahu-cli"
  end

  test do
    assert_predicate libexec/"oahu-cli", :executable?
    assert_match version.to_s, shell_output("#{bin}/oahu-cli --version")
  end
end
