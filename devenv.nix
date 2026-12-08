{ pkgs, lib, ... }:

{
  # Tauri 2 toolchain: Rust for the shell, Node + pnpm for the webview UI.
  languages.rust.enable = true;

  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_22;
    pnpm.enable = true;
  };

  packages =
    [ pkgs.git ]
    ++ lib.optionals pkgs.stdenv.isDarwin [ pkgs.libiconv ]
    # Linux needs the WebKitGTK stack; macOS uses the system WebKit.
    ++ lib.optionals pkgs.stdenv.isLinux [
      pkgs.pkg-config
      pkgs.openssl
      pkgs.webkitgtk_4_1
      pkgs.gtk3
      pkgs.libsoup_3
      pkgs.librsvg
    ];

  scripts = {
    # Desktop app with hot reload.
    dev.exec = "pnpm install && pnpm tauri dev";
    # UI only, in a browser at http://localhost:1420 (mock data, no Rust build).
    ui.exec = "pnpm install && pnpm dev";
    # Type-check and bundle the UI, then check the Rust side.
    check.exec = "pnpm install && pnpm build && cargo check --manifest-path src-tauri/Cargo.toml";
    # Release bundle.
    bundle.exec = "pnpm install && pnpm tauri build";
  };

  enterShell = ''
    echo "policy-inspector: dev (desktop) | ui (browser) | check | bundle"
  '';
}
