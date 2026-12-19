# Homebrew formula for Reeisawake.
#   brew tap wavesree/reeisawake https://github.com/wavesree/reeisawake
#   brew trust wavesree/reeisawake
#   brew install reeisawake
#   reeisawake-setup
class Reeisawake < Formula
  desc "Keep your Mac awake, lid closed too, so you can use your AI agents from your phone"
  homepage "https://wavesree.github.io/reeisawake/"
  url "https://github.com/wavesree/reeisawake.git", revision: "5e995d0200006b480f0038f3784579a8dbcf8257"
  version "1.0.12"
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
    EOS
  end

  test do
    assert_match version.to_s, shell_output("/usr/bin/python3 #{libexec}/reeisawake --version")
  end
end
