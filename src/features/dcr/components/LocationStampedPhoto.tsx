import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import { buildMapPreview, buildStampLines, type StampInput } from "../utils/evidence";
import { MAP_TILE_HEADERS } from "../../../shared/map/tiles";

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

  // Same layout as the stamp the server burns into the saved JPEG: map bottom-left, LOCATION DETAILS beside it.
  return (
    <View style={styles.frame} accessibilityLabel="Captured photo with location stamp">
      <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />
      <View style={styles.stampRow}>
        <View style={[styles.map, { width: MAP_W, height: MAP_H }]}>
          {map ? (
            <>
              {map.tiles.map((t) => (
                <Image key={`${t.left}:${t.top}`} source={{ uri: t.url, headers: MAP_TILE_HEADERS }} style={{ position: "absolute", left: t.left, top: t.top, width: 256, height: 256 }} />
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
        <View style={styles.panel}>
          <Text style={styles.heading}>LOCATION DETAILS</Text>
          <Text style={styles.line} numberOfLines={1}>
            <Text style={styles.label}>Lat: </Text>{stamp.latitude.toFixed(6)}
          </Text>
          <Text style={styles.line} numberOfLines={1}>
            <Text style={styles.label}>Lng: </Text>{stamp.longitude.toFixed(6)}
          </Text>
          <Text style={styles.line} numberOfLines={3}>{lines.address}</Text>
          <Text style={styles.time} numberOfLines={1}>
            {lines.time}{stamp.accuracyKnown ? `  ·  ±${Math.round(stamp.accuracy)} m` : ""}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radii.lg, overflow: "hidden", backgroundColor: "#000" },
  photo: { width: "100%", aspectRatio: 4 / 3 },
  stampRow: {
    position: "absolute",
    left: spacing.xs,
    right: spacing.xs,
    bottom: spacing.xs,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  map: { borderWidth: 1, borderColor: "#fff", overflow: "hidden", backgroundColor: "#dfe3ee", alignItems: "center", justifyContent: "center" },
  marker: { position: "absolute", width: 18, height: 18 },
  attribution: { position: "absolute", right: 2, bottom: 0, fontSize: 7, color: "#333" },
  noMap: { fontSize: 10, color: "#555", textAlign: "center" },
  panel: { flex: 1, minHeight: MAP_H, padding: 6, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", gap: 1 },
  heading: { color: "#4facff", fontSize: 10, fontWeight: "800", marginBottom: 2 },
  label: { color: "#4facff", fontWeight: "600" },
  line: { color: "#fff", fontSize: 10.5, fontWeight: "600" },
  time: { color: "#dcdcdc", fontSize: 9.5, marginTop: 2 },
});
