import React from "react";
import { Image, type StyleProp, type ImageStyle } from "react-native";
import { supportIconSources, type SupportIconName } from "./icons/index";

export type { SupportIconName };

export function SupportIcon({
  name,
  size,
  color,
  style,
}: {
  name: SupportIconName;
  size: number;
  color: string;
  style?: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      source={supportIconSources[name]}
      accessible={false}
      importantForAccessibility="no"
      style={[{ width: size, height: size, tintColor: color }, style]}
    />
  );
}
