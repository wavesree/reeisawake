# Homebrew formula for Reeisawake.
#   brew tap wavesree/reeisawake https://github.com/wavesree/reeisawake
#   brew trust wavesree/reeisawake
#   brew install reeisawake
#   reeisawake-setup
class Reeisawake < Formula
  desc "Keep your Mac awake, lid closed too, with Telegram phone approvals for AI agents"
  homepage "https://wavesree.github.io/reeisawake/"
  url "https://github.com/wavesree/reeisawake.git", revision: "16a8a4cd0dff2e04c5cdcbab2de08b3b610ff407"
  version "1.0.14"
  license "MIT"
  head "https://github.com/wavesree/reeisawake.git", branch: "main"

  depends_on :macos

  def install
    libexec.install Dir["*"]
    (bin/"reeisawake-setup").write <<~EOS
      #!/bin/bash
      exec /bin/bash "#{opt_libexec}/install.sh" "$@"
    EOS
  end

  def caveats
    <<~EOS
      Finish the setup (background service, menu bar app, phone alerts):
        reeisawake-setup
      It asks for your Mac password once, only to allow keeping the Mac awake with the lid closed.
      Pair phone pairs Remote through the free relay, so controls and approvals work there. Telegram is the fallback.
    EOS
  end

  test do
    assert_match version.to_s, shell_output("/usr/bin/python3 #{libexec}/reeisawake --version")
  end
end
