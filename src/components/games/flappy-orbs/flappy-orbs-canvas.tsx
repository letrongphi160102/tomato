'use client';

import * as React from 'react';

import type { FlappyOrbsMapId, FlappyOrbsSkinId } from '@/lib/flappy-orbs/catalog';
import {
  FlappyOrbsEngine,
  type FlappyOrbsHudSnapshot,
  type FlappyOrbsPhase,
  type FlappyOrbsRunFinishedPayload,
} from '@/lib/flappy-orbs/render/engine';

export interface FlappyOrbsCanvasProps {
  readonly engineRef: React.MutableRefObject<FlappyOrbsEngine | null>;
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly muted: boolean;
  readonly initialSeed: number;
  readonly ariaLabel: string;
  readonly onPhaseChange: (phase: FlappyOrbsPhase) => void;
  readonly onHudChange: (hud: FlappyOrbsHudSnapshot) => void;
  readonly onRunFinished: (payload: FlappyOrbsRunFinishedPayload) => void;
  readonly onWebglUnavailable: () => void;
  readonly onBeforeFirstFlap: () => { readonly seed: number } | void;
}

export function FlappyOrbsCanvas({
  engineRef,
  mapId,
  skinId,
  muted,
  initialSeed,
  ariaLabel,
  onPhaseChange,
  onHudChange,
  onRunFinished,
  onWebglUnavailable,
  onBeforeFirstFlap,
}: FlappyOrbsCanvasProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const callbacksRef = React.useRef({
    onPhaseChange,
    onHudChange,
    onRunFinished,
    onWebglUnavailable,
    onBeforeFirstFlap,
  });

  React.useEffect(() => {
    callbacksRef.current = {
      onPhaseChange,
      onHudChange,
      onRunFinished,
      onWebglUnavailable,
      onBeforeFirstFlap,
    };
  }, [onPhaseChange, onHudChange, onRunFinished, onWebglUnavailable, onBeforeFirstFlap]);

  const initialConfigRef = React.useRef({ mapId, skinId, muted, initialSeed });

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }

    const engine = new FlappyOrbsEngine({
      initialMapId: initialConfigRef.current.mapId,
      initialSkinId: initialConfigRef.current.skinId,
      initialMuted: initialConfigRef.current.muted,
      initialSeed: initialConfigRef.current.initialSeed,
      callbacks: {
        onPhaseChange: (phase) => callbacksRef.current.onPhaseChange(phase),
        onHudChange: (hud) => callbacksRef.current.onHudChange(hud),
        onRunFinished: (payload) => callbacksRef.current.onRunFinished(payload),
        onWebglUnavailable: () => callbacksRef.current.onWebglUnavailable(),
        onBeforeFirstFlap: () => callbacksRef.current.onBeforeFirstFlap(),
      },
    });
    engineRef.current = engine;
    void engine.init(host);

    return () => {
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      engine.destroy();
    };
  }, [engineRef]);

  React.useEffect(() => {
    engineRef.current?.setMap(mapId);
  }, [engineRef, mapId]);

  React.useEffect(() => {
    engineRef.current?.setSkin(skinId);
  }, [engineRef, skinId]);

  React.useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [engineRef, muted]);

  return (
    <div
      ref={hostRef}
      role="application"
      aria-label={ariaLabel}
      className="h-full w-full touch-none select-none overflow-hidden"
    />
  );
}
