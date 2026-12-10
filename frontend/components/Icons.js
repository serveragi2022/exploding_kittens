"use client";
// Line icons from lucide-react (ISC licence) instead of emoji.
import {
  Bomb, Atom, LifeBuoy, Skull, Footprints, Dog, Sun, Flame, Ban, Swords, Sword, Crosshair, Repeat2,
  Biohazard, SkipForward, FastForward, Undo2, HandHelping, Shuffle, Eye, Telescope, Wand2, WandSparkles,
  Share2, Megaphone, ArrowDownToLine, ArrowUpDown, Trash2, CookingPot, Magnet, Crown, Drumstick, Shovel,
  Mountain, Cat, PawPrint, Pizza, Rainbow, Citrus, Bird, Fish, Rabbit, Squirrel, Turtle, Rat, Snail, Bug,
  Bot, Ghost, Origami, Egg, Worm, Feather, CircleHelp, Carrot,
} from "lucide-react";

export const CARD_ICONS = {
  exploding_kitten: Bomb, imploding_kitten: Atom, defuse: LifeBuoy, zombie_kitten: Biohazard,
  streaking_kitten: Footprints, barking_kitten: Dog, godcat: Sun, devilcat: Flame, nope: Ban,
  attack: Swords, attack_2x: Sword, targeted_attack: Crosshair, personal_attack: Repeat2,
  attack_of_the_dead: Skull, skip: SkipForward, super_skip: FastForward, reverse: Undo2,
  favor: HandHelping, shuffle: Shuffle, see_future: Eye, see_future_5: Telescope,
  alter_future: Wand2, alter_future_5: WandSparkles, share_future: Share2, reveal_future: Megaphone,
  draw_bottom: ArrowDownToLine, raising_heck: Flame, bury: Shovel, swap_top_bottom: ArrowUpDown,
  garbage_collection: Trash2, potluck: CookingPot, ill_take_that: Magnet, tower_of_power: Crown,
  feed_the_dead: Drumstick, grave_robber: Shovel, clairvoyance: Eye, armageddon: Mountain,
  tacocat: Pizza, hairy_potato: Carrot, rainbow_cat: Rainbow, cattermelon: Citrus, beard_cat: Cat,
  feral_cat: PawPrint,
};

export function CardIcon({ type, className = "" }) {
  const C = CARD_ICONS[type] || CircleHelp;
  return <C className={className} strokeWidth={1.75} aria-hidden />;
}

export const AVATAR_ICONS = {
  cat: Cat, paw: PawPrint, dog: Dog, bird: Bird, fish: Fish, rabbit: Rabbit, squirrel: Squirrel,
  turtle: Turtle, rat: Rat, snail: Snail, bug: Bug, worm: Worm, feather: Feather, egg: Egg,
  origami: Origami, ghost: Ghost, bot: Bot,
};

// Unknown ids (e.g. old emoji avatars saved in history) fall back to the cat.
export function Avatar({ id, className = "h-6 w-6" }) {
  const C = AVATAR_ICONS[id] || Cat;
  return <C className={`inline-block shrink-0 ${className}`} strokeWidth={2} aria-label={id || "cat"} />;
}
