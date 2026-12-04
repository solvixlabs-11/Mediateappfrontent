import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import { buildMapPreview, buildStampLines, type StampInput } from "../utils/evidence";

const MAP_W = 104;
const MAP_H = 78;

interface Props {
  photoUri: string;
  stamp: StampInput;
}

/** The real captured photo with its GPS stamp (coordinates, accuracy, address, time) and a small real map. */
export function LocationStampedPhoto({ photoUri, stamp }: Props) {
  const lines = buildStampLines(stamp);
  const map = buildMapPreview(stamp.latitude, stamp.longitude, MAP_W, MAP_H, 16);

  return (
    <View style={styles.frame} accessibilityLabel="Captured photo with location stamp">
      <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />
      <View style={styles.stampBar}>
        <View style={[styles.map, { width: MAP_W, height: MAP_H }]}>
          {map ? (
            <>
              {map.tiles.map((t) => (
                <Image key={`${t.left}:${t.top}`} source={{ uri: t.url }} style={{ position: "absolute", left: t.left, top: t.top, width: 256, height: 256 }} />
              ))}
              <View style={[styles.marker, { left: map.marker.left - 9, top: map.marker.top - 18 }]}>
                <Feather name="map-pin" size={18} color={colors.accentRed} />
              </View>
              <Text style={styles.attribution}>© OpenStreetMap</Text>
            </>
          ) : (
            <Text style={styles.noMap}>Map unavailable</Text>
          )}
        </View>
        <View style={styles.text}>
          <Text style={styles.line} numberOfLines={1}>{lines.coordinates}</Text>
          <Text style={styles.line} numberOfLines={1}>{lines.accuracy}</Text>
          <Text style={styles.line} numberOfLines={3}>{lines.address}</Text>
          <Text style={styles.time} numberOfLines={1}>{lines.time}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radii.lg, overflow: "hidden", backgroundColor: "#000" },
  photo: { width: "100%", aspectRatio: 4 / 3 },
  stampBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  map: { borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#dfe3ee", alignItems: "center", justifyContent: "center" },
  marker: { position: "absolute", width: 18, height: 18 },
  attribution: { position: "absolute", right: 2, bottom: 0, fontSize: 8, color: "#333", backgroundColor: "rgba(255,255,255,0.7)" },
  noMap: { fontSize: 11, color: "#555" },
  text: { flex: 1, justifyContent: "center", gap: 1 },
  line: { color: "#fff", fontSize: 11, fontWeight: "600" },
  time: { color: "#e5e7eb", fontSize: 10 },
});
