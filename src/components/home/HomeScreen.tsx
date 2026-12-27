"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MotionConfig, motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { AudioControls } from "@/components/audio/AudioControls";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { TextField } from "@/components/ui/TextField";
import { Card, type CardFaceValue } from "@/components/card/Card";
import { audioManager } from "@/lib/audio/audioManager";
import { useMusic } from "@/hooks/useAudio";
import {
  CARD_HERO_DEAL_TRANSITION,
  CARD_HERO_FLIP_DELAY_S,
  CARD_LIFT_SPRING,
} from "@/components/card/card-motion";
import { HowToPlayButton } from "@/components/help/HowToPlayButton";
import { getGameClient } from "@/lib/client/socket-client";
import { loadPlayerName, savePlayerName } from "@/lib/client/storage";
import { normaliseRoomCode } from "@/lib/format";
import type { GameError } from "@/lib/client/game-client";
import { errorMessage } from "@/i18n/errors";
import { messageId, type UiMessage } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";

interface HomeScreenProps {
  initialRoomCode?: string;
}

export function HomeScreen({ initialRoomCode = "" }: HomeScreenProps) {
  const router = useRouter();
  const t = useTranslations("Home");
  const format = useMessageFormatter();
  const client = useMemo(() => getGameClient(), []);

  const [name, setName] = useState(() => loadPlayerName());
  const [roomCode, setRoomCode] = useState(() => normaliseRoomCode(initialRoomCode));
  const [nameError, setNameError] = useState<UiMessage | null>(null);
  const [error, setError] = useState<UiMessage | null>(null);
  const [pending, setPending] = useState<"create" | "join" | null>(null);
  useMusic("menu");
  const errorText = error ? format(error) : "";
  const liveError = useLiveText(
    error ? messageId(error) : "home-error:none",
    errorText,
  );

  useEffect(() => {
    client.connect();
  }, [client]);

  async function createGame() {
    setNameError(null);
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      audioManager.playSfx("invalidMove");
      setNameError({ key: "Home.errors.enterName" });
      return;
    }
    savePlayerName(trimmed);
    setPending("create");
    try {
      const session = await client.createRoom(trimmed);
      router.push(`/room/${session.code}`);
    } catch (caught) {
      audioManager.playSfx("invalidMove");
      const failure = caught as GameError;
      setError(
        failure.code ? errorMessage(failure.code) : { key: "Home.errors.create" },
      );
    } finally {
      setPending(null);
    }
  }

  async function joinGame() {
    setNameError(null);
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      audioManager.playSfx("invalidMove");
      setNameError({ key: "Home.errors.enterName" });
      return;
    }
    const code = normaliseRoomCode(roomCode);
    if (code.length !== 6) {
      audioManager.playSfx("invalidMove");
      setError({ key: "Home.errors.roomCode" });
      return;
    }
    savePlayerName(trimmed);
    setPending("join");
    try {
      const session = await client.joinRoom(code, trimmed);
      router.push(`/room/${session.code}`);
    } catch (caught) {
      audioManager.playSfx("invalidMove");
      const failure = caught as GameError;
      setError(
        failure.code ? errorMessage(failure.code) : { key: "Home.errors.join" },
      );
    } finally {
      setPending(null);
    }
  }

  const busy = pending !== null;

  return (
    <div className="w-full overflow-x-clip">
      <main className="relative mx-auto flex min-h-dvh w-full max-w-[1200px] flex-col px-6 py-10 md:items-center md:py-8 xl:items-start xl:px-0 min-[1440px]:py-0">
        <DesktopHero />

        <div className="absolute right-6 top-10 z-20 flex items-center gap-2 xl:right-0">
          <LanguageSwitcher />
          <AudioControls />
        </div>

        <div className="flex w-full flex-col md:my-auto md:w-[482px]">
          <div className="md:hidden">
            <CardFan />
          </div>

          <div className="mt-5 flex items-center gap-3 md:mt-0 md:gap-4">
            <Image
              src="/logo.png"
              alt=""
              width={1254}
              height={1254}
              sizes="(min-width: 768px) 64px, 56px"
              preload
              className="h-14 w-14 shrink-0 md:h-16 md:w-16"
            />
            <h1 className="text-[40px] font-extrabold leading-[44px] tracking-[-1px] text-tile md:text-display-xl md:leading-[68px] md:tracking-[-2px]">
              Dutch Call
            </h1>
          </div>
          <p className="mt-3 max-w-[342px] text-body text-glaze md:mt-2 md:max-w-[412px]">
            {t("tagline")}
          </p>

          <div className="mt-4 flex flex-col gap-5 md:mt-8 md:gap-0 md:rounded-panel md:bg-raised md:p-6">
            <div className="flex flex-col gap-3">
              <TextField
                label={t("nameLabel")}
                placeholder={t("namePlaceholder")}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError(null);
                }}
                maxLength={24}
                autoComplete="nickname"
                error={nameError ? format(nameError) : null}
              />
              <Button variant="primary" fullWidth onClick={createGame} disabled={busy}>
                {pending === "create" ? t("creating") : t("create")}
              </Button>
            </div>

            <p className="text-center text-label text-glaze md:mt-3">
              {t("orJoin")}
            </p>

            <div className="flex flex-col gap-3 md:mt-3 md:flex-row md:items-end md:gap-4">
              <TextField
                label={t("roomCodeLabel")}
                placeholder="KQ7M4X"
                value={roomCode}
                onChange={(event) => setRoomCode(normaliseRoomCode(event.target.value))}
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className="flex-1"
              />
              <Button
                variant="secondary"
                fullWidth
                onClick={joinGame}
                disabled={busy}
                className="md:w-[89px] md:px-0"
              >
                {pending === "join" ? (
                  t("joining")
                ) : (
                  <>
                    <span className="md:hidden">{t("join")}</span>
                    <span className="hidden md:inline">{t("joinShort")}</span>
                  </>
                )}
              </Button>
            </div>

            {error ? (
              <p className="text-caption text-danger md:mt-3">{errorText}</p>
            ) : null}
            <p className="sr-only" role="alert">
              {liveError}
            </p>

            {/* Practice (plan §13 exception): the in-process bot table. Styled
                like the other Home actions (secondary outline) so it reads as a
                real button without becoming a second orange primary action. */}
            <Button
              variant="secondary"
              fullWidth
              className="md:mt-3"
              onClick={() => router.push("/practice")}
            >
              {t("playWithBots")}
            </Button>
            <p className="mt-2 text-caption text-glaze">
              {t("practiceNote")}
            </p>
          </div>

          <HowToPlayButton appearance="link" className="mt-3" />
        </div>
      </main>
    </div>
  );
}

interface HeroCardSpec {
  cardId: string;
  face: CardFaceValue | null;
  left: number;
  top: number;
  z: number;
  width: number;
  rotate: number;
  originTopLeft?: boolean;
  shadow?: boolean;
  /** Entrance delay in seconds, so the fan deals out instead of popping in. */
  dealDelay: number;
  /** Offset back to the stacked-deck point the deal starts from. */
  stackDx: number;
  stackDy: number;
  interactive?: boolean;
}

/**
 * The fanned cards in the design's Home hero: back, back, face-up King.
 * Dealt out of one stacked deck point with staggered expo-out glides; the
 * face-up King flips once it has fanned out.
 */
const MOBILE_FAN: HeroCardSpec[] = [
  {
    cardId: "home-mobile-fan-1",
    face: null,
    left: 31,
    top: 56,
    z: 1,
    width: 92,
    rotate: -18,
    originTopLeft: true,
    dealDelay: 0.05,
    stackDx: 94,
    stackDy: -26,
  },
  {
    cardId: "home-mobile-fan-2",
    face: null,
    left: 125,
    top: 27,
    z: 2,
    width: 92,
    rotate: 0,
    dealDelay: 0.11,
    stackDx: 0,
    stackDy: 3,
  },
  {
    cardId: "home-mobile-fan-3",
    face: { rank: "K", suit: "S" },
    left: 223,
    top: 28,
    z: 3,
    width: 92,
    rotate: 18,
    originTopLeft: true,
    dealDelay: 0.17,
    stackDx: -98,
    stackDy: 2,
  },
];

function CardFan() {
  return (
    <MotionConfig reducedMotion="user">
      <div
        className="pointer-events-none relative h-[190px] w-[342px] max-w-full self-center"
        aria-hidden="true"
      >
        {MOBILE_FAN.map((card) => (
          <AnimatedHeroCard key={card.cardId} {...card} />
        ))}
      </div>
    </MotionConfig>
  );
}

/**
 * The desktop hero: a soft diagonal Delft field (darker top-left, lighter
 * bottom-right) that dissolves into the ink table behind a five-card fan,
 * with the three scoring reminders reserved beneath it (Figma Home desktop,
 * 5:2). The fixed 748 px composition is drawn for 1440; between 1280–1439 it
 * is scaled to 0.92 so the field and cards never clip.
 */
function DesktopHero() {
  return (
    <MotionConfig reducedMotion="user">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden xl:block xl:scale-[0.92] min-[1440px]:scale-100"
      >
        <div className="absolute left-[430px] top-[-30px] h-[940px] w-[960px] bg-[linear-gradient(135deg,var(--color-delft)_50%,var(--color-delft-light)_50%)] [mask-image:radial-gradient(ellipse_60%_56%_at_52%_48%,black_0%,black_34%,transparent_78%)] [-webkit-mask-image:radial-gradient(ellipse_60%_56%_at_52%_48%,black_0%,black_34%,transparent_78%)]" />

        <AnimatedHeroCard
          cardId="home-desktop-fan-1"
          face={null}
          left={581}
          top={373}
          z={1}
          width={156}
          rotate={0}
          shadow={false}
          dealDelay={0.04}
          stackDx={246}
          stackDy={-28}
          interactive
        />
        <AnimatedHeroCard
          cardId="home-desktop-fan-2"
          face={null}
          left={713}
          top={344}
          z={2}
          width={156}
          rotate={0}
          dealDelay={0.095}
          stackDx={114}
          stackDy={1}
          interactive
        />
        <AnimatedHeroCard
          cardId="home-desktop-fan-3"
          face={{ rank: "A", suit: "H" }}
          left={837}
          top={309}
          z={3}
          width={156}
          rotate={0}
          dealDelay={0.15}
          stackDx={-10}
          stackDy={36}
          interactive
        />
        <AnimatedHeroCard
          cardId="home-desktop-fan-4"
          face={{ rank: "K", suit: "S" }}
          left={954}
          top={341}
          z={4}
          width={156}
          rotate={12}
          dealDelay={0.205}
          stackDx={-127}
          stackDy={4}
          interactive
        />
        <AnimatedHeroCard
          cardId="home-desktop-fan-5"
          face={null}
          left={1089}
          top={375}
          z={5}
          width={156}
          rotate={0}
          dealDelay={0.26}
          stackDx={-262}
          stackDy={-30}
          interactive
        />
      </div>
    </MotionConfig>
  );
}

function AnimatedHeroCard({
  cardId,
  face,
  left,
  top,
  z,
  width,
  rotate,
  originTopLeft = false,
  shadow = true,
  dealDelay,
  stackDx,
  stackDy,
  interactive = false,
}: HeroCardSpec) {
  const faceUp = face !== null;
  return (
    <div className="absolute" style={{ left, top, zIndex: z }}>
      <motion.div
        className={originTopLeft ? "origin-top-left" : undefined}
        initial={{
          opacity: 0,
          x: stackDx,
          y: stackDy,
          rotate: 0,
          scale: 0.84,
        }}
        animate={{ opacity: 1, x: 0, y: 0, rotate, scale: 1 }}
        transition={{ ...CARD_HERO_DEAL_TRANSITION, delay: dealDelay }}
      >
        <motion.div
          className={interactive ? "pointer-events-auto rounded-card" : undefined}
          whileHover={
            interactive ? { y: -8, scale: 1.025 } : undefined
          }
          transition={CARD_LIFT_SPRING}
        >
          <Card
            cardId={cardId}
            face={face}
            width={width}
            flipOnMount={faceUp}
            flipDelay={dealDelay + CARD_HERO_FLIP_DELAY_S}
            className={
              shadow
                ? "shadow-[0_18px_36px_-10px_rgba(4,10,28,0.5)]"
                : undefined
            }
          />
        </motion.div>
      </motion.div>
    </div>
  );
}
