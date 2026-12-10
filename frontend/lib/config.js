// Empty string = same origin (sandbox/all-in-one mode proxies /api and /socket.io).
export const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");

export const AVATARS = ["cat", "paw", "dog", "bird", "fish", "rabbit", "squirrel", "turtle", "rat", "snail", "bug", "feather", "egg", "origami", "ghost", "bot"];
export const EXPANSION_ORDER = ["party", "imploding", "streaking", "barking", "zombie", "goodvsevil", "nsfw", "recipes"];
