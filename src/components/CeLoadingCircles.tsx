import React from 'react';

export type LoaderTier = 'easy' | 'medium' | 'hard';

export function CeLoadingCircle({ tier = 'medium', size = 44, label }: { tier?: LoaderTier; size?: number; label?: string }) {
  return (
    <div data-layer={`loader/${tier}`} className="inline-flex flex-col items-center gap-2">
      {tier === 'easy' && (
        <span
          style={{ width: size, height: size }}
          className="block rounded-full border-[3px] border-white/10 border-t-[#3fe0ff] animate-spin"
        />
      )}
      {tier === 'medium' && (
        <span style={{ width: size, height: size }} className="relative flex items-center justify-center">
          <span className="absolute inset-0 rounded-full border-[3px] border-[#3fe0ff]/20 border-t-[#3fe0ff] border-r-[#44d895] animate-spin" />
          <span className="w-3/5 h-3/5 rounded-full border-2 border-[#44d895]/30 border-b-[#44d895] animate-[spin_0.9s_linear_infinite_reverse]" />
        </span>
      )}
      {tier === 'hard' && (
        <span style={{ width: size, height: size }} className="relative flex items-center justify-center">
          <span className="absolute inset-0 rounded-full border-2 border-[#d4af37]/25 border-t-[#d4af37] shadow-[0_0_18px_rgba(212,175,55,0.45)] animate-spin" />
          <span className="absolute inset-1.5 rounded-full border-2 border-[#3fe0ff]/25 border-b-[#3fe0ff] animate-[spin_1.1s_linear_infinite_reverse]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#d4af37] animate-pulse" />
        </span>
      )}
      {label && <span className="text-xs font-semibold text-[#f4f7fa]/75">{label}</span>}
    </div>
  );
}
