import { createModernMetingProvider, NyxPlayer } from "nyx-player-solid";
import "nyx-player-solid/style";
import type { PlayerConfig } from "@/toolkit/themeConfig";

export default function MusicPlayer(props: PlayerConfig) {
  const provider = props.metingBaseURL
    ? createModernMetingProvider({
        baseURL: props.metingBaseURL,
        urlSource: props.metingUrlSource ?? "outer",
      })
    : undefined;
  return (
    <NyxPlayer
      urls={props.urls ?? []}
      provider={provider}
      preset={props.preset ?? "shokax"}
      darkModeTarget={props.darkModeTarget ?? ':root[data-theme="dark"]'}
      showBtn="#nyx-show-btn"
      playBtn="#nyx-play-btn"
    />
  );
}
