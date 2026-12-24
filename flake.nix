{
  description = "Development tools of lina-blog: Bun and Node.js";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
    in
    {
      # Only the tools that package.json cannot pin. The others (cf, Biome, TypeScript, …) are
      # devDependencies, pinned by bun.lock.
      devShells.x86_64-linux.default = pkgs.mkShellNoCC {
        packages = [
          pkgs.bun
          pkgs.nodejs_26
        ];
      };
    };
}
