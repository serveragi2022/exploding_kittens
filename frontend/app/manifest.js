export default function manifest() {
  return {
    name: "Exploding Kittens – Party Edition",
    short_name: "Kittens",
    description: "Real-time multiplayer card game with cats.",
    start_url: "/",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#2a1660",
    theme_color: "#2a1660",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
  };
}
