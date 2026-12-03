import * as Dialog from "../../components/ui/Dialog";
import {
  ComposerContextId,
  COMPOSER_CONTEXT_TERMINAL_TEXT_MAX_CHARS,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import * as Clipboard from "expo-clipboard";
import { msg, T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText as Text } from "../../components/ui/AppText";
import { Sheet } from "../../components/ui/Sheet";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { uuidv4 } from "../../lib/uuid";
import { m } from "../../i18n/messages";
import { insertComposerDraftContext } from "../../state/use-composer-drafts";
import type { TerminalCapture } from "./terminalCapture";

export function TerminalContextSheet(props: {
  capture: TerminalCapture;
  environmentId: EnvironmentId;
  threadId: ThreadId;
  terminalId: string;
  terminalLabel: string;
  onClose: () => void;
  onAttach: () => void;
}) {
  const insets = useSafeAreaInsets();
  const gt = useGT();
  const lines = props.capture.text.replace(/\n+$/, "").split("\n");
  const [range, setRange] = useState({ start: 0, end: lines.length - 1 });
  const [anchor, setAnchor] = useState<number | null>(null);
  // What the clipboard last received from this sheet, so its button can say so.
  const [copied, setCopied] = useState<string | null>(null);
  const selectedText = lines.slice(range.start, range.end + 1).join("\n");
  const copy = (text: string) => {
    setCopied(text);
    void Clipboard.setStringAsync(text).catch(() =>
      setCopied((current) => (current === text ? null : current)),
    );
  };
  const tooLarge = selectedText.length > COMPOSER_CONTEXT_TERMINAL_TEXT_MAX_CHARS;
  const attach = () => {
    if (!selectedText.trim() || tooLarge) return;
    const record = {
      version: 1 as const,
      kind: "terminal" as const,
      contextId: ComposerContextId.make(uuidv4()),
      // oxlint-disable-next-line t3code/no-untranslated-copy -- context label sent to the agent with the terminal text
      label: `${props.terminalLabel} · lines ${range.start + 1}–${range.end + 1} of visible output`,
      terminalId: props.terminalId,
      // oxlint-disable-next-line t3code/no-untranslated-copy -- context label sent to the agent with the terminal text
      terminalLabel: `${props.terminalLabel} (visible output)`,
      lineStart: range.start + 1,
      lineEnd: range.end + 1,
      text: selectedText,
    };
    if (
      !insertComposerDraftContext(`${props.environmentId}:${props.threadId}`, {
        text: formatComposerContextReference(record),
        context: { version: 1, records: [record] },
      })
    ) {
      Dialog.alert(
        m(msg("Too many context items")),
        m(msg("Remove some context from the draft and try again.")),
      );
      return;
    }
    props.onAttach();
  };
  return (
    <Sheet title={gt`Terminal output`} onClose={props.onClose}>
      <ScrollView
        nestedScrollEnabled
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 }}
      >
        {props.capture.links.length > 0 ? (
          <View className="pb-5">
            <Text className="pb-2 text-sm font-t3-bold text-foreground">
              <T>Links</T>
            </Text>
            <View className="overflow-hidden rounded-xl bg-card-alt">
              {props.capture.links.map((url, index) => (
                <View
                  key={url}
                  className={
                    index === 0
                      ? "flex-row items-center gap-1 py-1 pl-3 pr-1"
                      : "flex-row items-center gap-1 border-t border-border py-1 pl-3 pr-1"
                  }
                >
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={gt`Open ${{ url }}`}
                    accessibilityHint={gt`Long press to copy the link.`}
                    className="flex-1 py-2"
                    onPress={() =>
                      void tryOpenExternalUrl(url, "external-link").then((opened) => {
                        if (!opened) Dialog.alert(gt`Could not open link`, url);
                      })
                    }
                    onLongPress={() => copy(url)}
                  >
                    <Text className="font-mono text-sm text-primary-text">{url}</Text>
                  </Pressable>
                  <IconButton
                    accessibilityLabel={copied === url ? gt`Link copied` : gt`Copy link`}
                    icon={copied === url ? "checkmark" : "doc.on.doc"}
                    onPress={() => copy(url)}
                  />
                </View>
              ))}
            </View>
          </View>
        ) : null}
        <Text className="pb-4 text-sm text-foreground-muted">
          <T>Tap the first and last line to select a range.</T>
        </Text>
        <View className="overflow-hidden rounded-xl bg-card-alt">
          {lines.map(
            (line, index) => (
              /* oxlint-disable react/no-array-index-key -- Selection is addressed by line number in this captured terminal snapshot. */ <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={gt`Line ${{ number: index + 1 }}: ${{ line }}`}
                accessibilityState={{ selected: index >= range.start && index <= range.end }}
                onPress={() => {
                  if (anchor === null) {
                    setAnchor(index);
                    setRange({ start: index, end: index });
                  } else {
                    setRange({ start: Math.min(anchor, index), end: Math.max(anchor, index) });
                    setAnchor(null);
                  }
                }}
                className={
                  index >= range.start && index <= range.end
                    ? "flex-row gap-3 bg-primary/10 px-3 py-2"
                    : "flex-row gap-3 px-3 py-2"
                }
              >
                <Text className="w-8 text-right font-mono text-sm text-foreground-muted">
                  {index + 1}
                </Text>
                <Text className="flex-1 font-mono text-sm text-foreground">{line || " "}</Text>
              </Pressable>
            ) /* oxlint-enable react/no-array-index-key */,
          )}
        </View>
      </ScrollView>
      <View
        className="gap-3 border-t border-border px-5 pt-4"
        style={{ paddingBottom: Math.max(16, insets.bottom) }}
      >
        {tooLarge ? (
          <Text className="text-sm text-foreground-muted">
            <T>Select fewer lines to fit the context limit.</T>
          </Text>
        ) : null}
        <Button
          label={copied === selectedText ? gt`Copied` : gt`Copy selected output`}
          icon={copied === selectedText ? "checkmark" : "doc.on.doc"}
          fullWidth
          disabled={!selectedText.trim()}
          onPress={() => copy(selectedText)}
        />
        <Button
          label={gt`Attach selected output`}
          tone="primary"
          fullWidth
          disabled={!selectedText.trim() || tooLarge}
          onPress={attach}
        />
      </View>
    </Sheet>
  );
}
