// Thin wrapper so the sandbox preview serves the real frontend in ../../frontend
import Layout from "../../frontend/app/layout";

export const metadata = {
  title: "Exploding Kittens – Party Edition",
  description: "Real-time multiplayer card game for 2–15 players. Dodge the kittens, outsmart your friends.",
};
export const viewport = { themeColor: "#1a1038", width: "device-width", initialScale: 1 };

export default Layout;
