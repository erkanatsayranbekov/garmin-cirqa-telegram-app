import { inflateRawSync } from "node:zlib";

export const MAX_FIT_DOWNLOAD_BYTES = 16 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 16 * 1024 * 1024;
const MAX_MESSAGES = 120_000;
const MAX_VALUES = 600_000;
const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);

export class FitError extends Error {
  constructor(
    public readonly code:
      | "invalid-fit"
      | "invalid-zip"
      | "unsupported-fit"
      | "limit",
  ) {
    super(code);
  }
}

export type FitRow = Record<string, number | string | (number | null)[]>;
export interface FitActivity {
  records: FitRow[];
  sessions: FitRow[];
  laps: FitRow[];
  lengths: FitRow[];
  sets: FitRow[];
  workoutSteps: FitRow[];
  zones: FitRow[];
}
type FitGroup = keyof FitActivity;

function field(
  name: string,
  type: string,
  unit: string,
  scale = 1,
  offset = 0,
  array = false,
) {
  return { name, type, unit, scale, offset, array };
}
// Selected FIT Global Profile fields. Field numbers are local to the global message.
export const fitFields: Record<
  FitGroup,
  Record<number, ReturnType<typeof field>>
> = {
  records: {
    0: field("position_lat", "sint32", "°"),
    1: field("position_long", "sint32", "°"),
    2: field("altitude", "uint16", "m", 5, 500),
    3: field("heart_rate", "uint8", "bpm"),
    4: field("cadence", "uint8", "rpm"),
    5: field("distance", "uint32", "m", 100),
    6: field("speed", "uint16", "m/s", 1000),
    7: field("power", "uint16", "watts"),
    9: field("grade", "sint16", "%", 100),
    13: field("temperature", "sint8", "C"),
    31: field("gps_accuracy", "uint8", "m"),
    32: field("vertical_speed", "sint16", "m/s", 1000),
    33: field("calories", "uint16", "kcal"),
    39: field("vertical_oscillation", "uint16", "mm", 10),
    40: field("stance_time_percent", "uint16", "percent", 100),
    41: field("stance_time", "uint16", "ms", 10),
    50: field("zone", "uint8", ""),
    52: field("cadence256", "uint16", "rpm", 256),
    53: field("fractional_cadence", "uint8", "rpm", 128),
    73: field("enhanced_speed", "uint32", "m/s", 1000),
    78: field("enhanced_altitude", "uint32", "m", 5, 500),
    83: field("vertical_ratio", "uint16", "percent", 100),
    84: field("stance_time_balance", "uint16", "percent", 100),
    85: field("step_length", "uint16", "mm", 10),
    108: field("enhanced_respiration_rate", "uint16", "Breaths/min", 100),
    116: field("current_stress", "uint16", "", 100),
    253: field("timestamp", "date_time", "ISO 8601 UTC"),
  },
  sessions: {
    2: field("start_time", "date_time", "ISO 8601 UTC"),
    3: field("start_position_lat", "sint32", "°"),
    4: field("start_position_long", "sint32", "°"),
    5: field("sport", "sport", ""),
    6: field("sub_sport", "sub_sport", ""),
    7: field("total_elapsed_time", "uint32", "s", 1000),
    8: field("total_timer_time", "uint32", "s", 1000),
    9: field("total_distance", "uint32", "m", 100),
    10: field("total_cycles", "uint32", "cycles"),
    11: field("total_calories", "uint16", "kcal"),
    14: field("avg_speed", "uint16", "m/s", 1000),
    15: field("max_speed", "uint16", "m/s", 1000),
    16: field("avg_heart_rate", "uint8", "bpm"),
    17: field("max_heart_rate", "uint8", "bpm"),
    18: field("avg_cadence", "uint8", "rpm"),
    19: field("max_cadence", "uint8", "rpm"),
    20: field("avg_power", "uint16", "watts"),
    21: field("max_power", "uint16", "watts"),
    22: field("total_ascent", "uint16", "m"),
    23: field("total_descent", "uint16", "m"),
    24: field("total_training_effect", "uint8", "", 10),
    25: field("first_lap_index", "uint16", ""),
    26: field("num_laps", "uint16", ""),
    33: field("num_lengths", "uint16", "lengths"),
    38: field("end_position_lat", "sint32", "°"),
    39: field("end_position_long", "sint32", "°"),
    42: field("avg_stroke_distance", "uint16", "m", 100),
    43: field("swim_stroke", "swim_stroke", "swim_stroke"),
    44: field("pool_length", "uint16", "m", 100),
    47: field("num_active_lengths", "uint16", "lengths"),
    49: field("avg_altitude", "uint16", "m", 5, 500),
    50: field("max_altitude", "uint16", "m", 5, 500),
    51: field("gps_accuracy", "uint8", "m"),
    59: field("total_moving_time", "uint32", "s", 1000),
    64: field("min_heart_rate", "uint8", "bpm"),
    65: field("time_in_hr_zone", "uint32", "s", 1000, 0, true),
    66: field("time_in_speed_zone", "uint32", "s", 1000, 0, true),
    67: field("time_in_cadence_zone", "uint32", "s", 1000, 0, true),
    68: field("time_in_power_zone", "uint32", "s", 1000, 0, true),
    69: field("avg_lap_time", "uint32", "s", 1000),
    71: field("min_altitude", "uint16", "m", 5, 500),
    124: field("enhanced_avg_speed", "uint32", "m/s", 1000),
    125: field("enhanced_max_speed", "uint32", "m/s", 1000),
    126: field("enhanced_avg_altitude", "uint32", "m", 5, 500),
    127: field("enhanced_min_altitude", "uint32", "m", 5, 500),
    128: field("enhanced_max_altitude", "uint32", "m", 5, 500),
    137: field("total_anaerobic_training_effect", "uint8", "", 10),
    168: field("training_load_peak", "sint32", "", 65536),
    169: field("enhanced_avg_respiration_rate", "uint16", "Breaths/min", 100),
    170: field("enhanced_max_respiration_rate", "uint16", "Breaths/min", 100),
    253: field("timestamp", "date_time", "ISO 8601 UTC"),
    254: field("message_index", "message_index", ""),
  },
  laps: {
    2: field("start_time", "date_time", "ISO 8601 UTC"),
    3: field("start_position_lat", "sint32", "°"),
    4: field("start_position_long", "sint32", "°"),
    5: field("end_position_lat", "sint32", "°"),
    6: field("end_position_long", "sint32", "°"),
    7: field("total_elapsed_time", "uint32", "s", 1000),
    8: field("total_timer_time", "uint32", "s", 1000),
    9: field("total_distance", "uint32", "m", 100),
    10: field("total_cycles", "uint32", "cycles"),
    11: field("total_calories", "uint16", "kcal"),
    13: field("avg_speed", "uint16", "m/s", 1000),
    14: field("max_speed", "uint16", "m/s", 1000),
    15: field("avg_heart_rate", "uint8", "bpm"),
    16: field("max_heart_rate", "uint8", "bpm"),
    17: field("avg_cadence", "uint8", "rpm"),
    18: field("max_cadence", "uint8", "rpm"),
    19: field("avg_power", "uint16", "watts"),
    20: field("max_power", "uint16", "watts"),
    21: field("total_ascent", "uint16", "m"),
    22: field("total_descent", "uint16", "m"),
    23: field("intensity", "intensity", ""),
    24: field("lap_trigger", "lap_trigger", ""),
    25: field("sport", "sport", ""),
    38: field("swim_stroke", "swim_stroke", ""),
    39: field("sub_sport", "sub_sport", ""),
    40: field("num_active_lengths", "uint16", "lengths"),
    52: field("total_moving_time", "uint32", "s", 1000),
    57: field("time_in_hr_zone", "uint32", "s", 1000, 0, true),
    58: field("time_in_speed_zone", "uint32", "s", 1000, 0, true),
    59: field("time_in_cadence_zone", "uint32", "s", 1000, 0, true),
    60: field("time_in_power_zone", "uint32", "s", 1000, 0, true),
    61: field("repetition_num", "uint16", ""),
    63: field("min_heart_rate", "uint8", "bpm"),
    71: field("wkt_step_index", "message_index", ""),
    110: field("enhanced_avg_speed", "uint32", "m/s", 1000),
    111: field("enhanced_max_speed", "uint32", "m/s", 1000),
    112: field("enhanced_avg_altitude", "uint32", "m", 5, 500),
    113: field("enhanced_min_altitude", "uint32", "m", 5, 500),
    114: field("enhanced_max_altitude", "uint32", "m", 5, 500),
    136: field("enhanced_avg_respiration_rate", "uint16", "Breaths/min", 100),
    137: field("enhanced_max_respiration_rate", "uint16", "Breaths/min", 100),
    253: field("timestamp", "date_time", "ISO 8601 UTC"),
    254: field("message_index", "message_index", ""),
  },
  lengths: {
    2: field("start_time", "date_time", "ISO 8601 UTC"),
    3: field("total_elapsed_time", "uint32", "s", 1000),
    4: field("total_timer_time", "uint32", "s", 1000),
    5: field("total_strokes", "uint16", "strokes"),
    6: field("avg_speed", "uint16", "m/s", 1000),
    7: field("swim_stroke", "swim_stroke", "swim_stroke"),
    9: field("avg_swimming_cadence", "uint8", "strokes/min"),
    11: field("total_calories", "uint16", "kcal"),
    12: field("length_type", "length_type", ""),
    20: field("stroke_count", "uint16", "counts", 1, 0, true),
    22: field("enhanced_avg_respiration_rate", "uint16", "Breaths/min", 100),
    23: field("enhanced_max_respiration_rate", "uint16", "Breaths/min", 100),
    253: field("timestamp", "date_time", "ISO 8601 UTC"),
    254: field("message_index", "message_index", ""),
  },
  sets: {
    0: field("duration", "uint32", "s", 1000),
    3: field("repetitions", "uint16", ""),
    4: field("weight", "uint16", "kg", 16),
    5: field("set_type", "set_type", ""),
    6: field("start_time", "date_time", "ISO 8601 UTC"),
    7: field("category", "exercise_category", "", 1, 0, true),
    8: field("category_subtype", "uint16", "", 1, 0, true),
    9: field("weight_display_unit", "fit_base_unit", ""),
    10: field("message_index", "message_index", ""),
    11: field("wkt_step_index", "message_index", ""),
    254: field("timestamp", "date_time", "ISO 8601 UTC"),
  },
  workoutSteps: {
    0: field("wkt_step_name", "string", ""),
    1: field("duration_type", "wkt_step_duration", ""),
    3: field("target_type", "wkt_step_target", ""),
    7: field("intensity", "intensity", ""),
    9: field("equipment", "workout_equipment", ""),
    10: field("exercise_category", "exercise_category", ""),
    11: field("exercise_name", "uint16", ""),
    12: field("exercise_weight", "uint16", "kg", 100),
    254: field("message_index", "message_index", ""),
  },
  zones: {
    0: field("reference_mesg", "mesg_num", ""),
    1: field("reference_index", "message_index", ""),
    2: field("time_in_hr_zone", "uint32", "s", 1000, 0, true),
    3: field("time_in_speed_zone", "uint32", "s", 1000, 0, true),
    4: field("time_in_cadence_zone", "uint32", "s", 1000, 0, true),
    5: field("time_in_power_zone", "uint32", "s", 1000, 0, true),
    6: field("hr_zone_high_boundary", "uint8", "bpm", 1, 0, true),
    7: field("speed_zone_high_boundary", "uint16", "m/s", 1000, 0, true),
    9: field("power_zone_high_boundary", "uint16", "watts", 1, 0, true),
    10: field("hr_calc_type", "hr_zone_calc", ""),
    11: field("max_heart_rate", "uint8", ""),
    12: field("resting_heart_rate", "uint8", ""),
    13: field("threshold_heart_rate", "uint8", ""),
    15: field("functional_threshold_power", "uint16", ""),
    253: field("timestamp", "date_time", "ISO 8601 UTC"),
  },
};

const messageGroups: Record<number, FitGroup> = {
  18: "sessions",
  19: "laps",
  20: "records",
  27: "workoutSteps",
  101: "lengths",
  216: "zones",
  225: "sets",
};

const fitCrcTable = Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xa001 : 0);
  return crc;
});
const zipCrcTable = Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});

function fitCrc(bytes: Buffer) {
  let crc = 0;
  for (const byte of bytes) crc = (crc >>> 8) ^ fitCrcTable[(crc ^ byte) & 255];
  return crc;
}
function zipCrc(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ zipCrcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function checkZip(ok: boolean): asserts ok {
  if (!ok) throw new FitError("invalid-zip");
}

function extractFit(zip: Buffer): Buffer {
  // Locate the real EOCD, including an optional archive comment.
  let end = zip.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest) {
    if (
      zip.readUInt32LE(end) === 0x06054b50 &&
      end + 22 + zip.readUInt16LE(end + 20) === zip.length
    )
      break;
    end--;
  }
  checkZip(end >= earliest && zip.readUInt32LE(end + 4) === 0);
  const entries = zip.readUInt16LE(end + 10);
  checkZip(entries === zip.readUInt16LE(end + 8));
  if (entries > 64) throw new FitError("limit");
  const directory = zip.readUInt32LE(end + 16);
  checkZip(directory + zip.readUInt32LE(end + 12) === end);
  let cursor = directory;
  let found:
    | {
        start: number;
        compressed: number;
        expanded: number;
        method: number;
        crc: number;
      }
    | undefined;

  for (let i = 0; i < entries; i++) {
    checkZip(cursor + 46 <= end && zip.readUInt32LE(cursor) === 0x02014b50);
    const flags = zip.readUInt16LE(cursor + 8);
    const method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressed = zip.readUInt32LE(cursor + 20);
    const expanded = zip.readUInt32LE(cursor + 24);
    const nameSize = zip.readUInt16LE(cursor + 28);
    const next =
      cursor +
      46 +
      nameSize +
      zip.readUInt16LE(cursor + 30) +
      zip.readUInt16LE(cursor + 32);
    checkZip(next <= end && zip.readUInt16LE(cursor + 34) === 0);
    const header = zip.readUInt32LE(cursor + 42);
    const nameBytes = zip.subarray(cursor + 46, cursor + 46 + nameSize);
    const name = nameBytes.toString("utf8");
    cursor = next;
    checkZip(
      !name.includes("\0") &&
        !name.includes("\\") &&
        !name.startsWith("/") &&
        !name.split("/").includes(".."),
    );
    if (!name.toLowerCase().endsWith(".fit")) continue;
    checkZip(
      !found && (flags & ~0x080e) === 0 && (method === 0 || method === 8),
    );
    if (expanded > MAX_EXPANDED_BYTES) throw new FitError("limit");
    checkZip(
      expanded > 0 &&
        header + 30 <= directory &&
        zip.readUInt32LE(header) === 0x04034b50,
    );
    checkZip(
      zip.readUInt16LE(header + 6) === flags &&
        zip.readUInt16LE(header + 8) === method,
    );
    checkZip(zip.readUInt16LE(header + 26) === nameSize);
    checkZip(
      zip.subarray(header + 30, header + 30 + nameSize).equals(nameBytes),
    );
    const start = header + 30 + nameSize + zip.readUInt16LE(header + 28);
    checkZip(start + compressed <= directory);
    if (!(flags & 8)) {
      checkZip(
        zip.readUInt32LE(header + 14) === crc &&
          zip.readUInt32LE(header + 18) === compressed &&
          zip.readUInt32LE(header + 22) === expanded,
      );
    }
    found = { start, compressed, expanded, method, crc };
  }
  checkZip(cursor === end && !!found);
  const payload = zip.subarray(found.start, found.start + found.compressed);
  let bytes: Buffer;
  try {
    bytes =
      found.method === 0
        ? payload
        : inflateRawSync(payload, { maxOutputLength: found.expanded });
  } catch {
    throw new FitError("invalid-zip");
  }
  checkZip(bytes.length === found.expanded && zipCrc(bytes) === found.crc);
  return bytes;
}

interface WireField {
  number: number;
  size: number;
  base: number;
}
interface Definition {
  global: number;
  littleEndian: boolean;
  fields: WireField[];
  developerBytes: number;
}

function checkFit(ok: boolean): asserts ok {
  if (!ok) throw new FitError("invalid-fit");
}

const numberTypes: Record<
  number,
  { size: number; signed?: boolean; invalid: number }
> = {
  0: { size: 1, invalid: 255 },
  1: { size: 1, signed: true, invalid: 127 },
  2: { size: 1, invalid: 255 },
  3: { size: 2, signed: true, invalid: 32767 },
  4: { size: 2, invalid: 65535 },
  5: { size: 4, signed: true, invalid: 2147483647 },
  6: { size: 4, invalid: 4294967295 },
  10: { size: 1, invalid: 0 },
  11: { size: 2, invalid: 0 },
  12: { size: 4, invalid: 0 },
  13: { size: 1, invalid: 255 },
};
function integer(
  bytes: Buffer,
  p: number,
  base: number,
  little: boolean,
): number | null {
  const type = numberTypes[base];
  if (!type) return null;
  let value: number;
  if (type.signed)
    value = little
      ? bytes.readIntLE(p, type.size)
      : bytes.readIntBE(p, type.size);
  else
    value = little
      ? bytes.readUIntLE(p, type.size)
      : bytes.readUIntBE(p, type.size);
  return value === type.invalid ? null : value;
}
function timestamp(value: number): string | undefined {
  // FIT values below this threshold are system-relative and cannot locate an instant in UTC.
  if (value < 0x10000000 || value >= 0xffffffff) return undefined;
  return new Date(FIT_EPOCH_MS + value * 1000).toISOString();
}
const wireTypes: Record<string, number> = {
  string: 7,
  sint8: 1,
  uint8: 2,
  sint16: 3,
  uint16: 4,
  sint32: 5,
  uint32: 6,
  date_time: 6,
  message_index: 4,
  mesg_num: 4,
  exercise_category: 4,
  fit_base_unit: 4,
};
function readField(
  bytes: Buffer,
  start: number,
  def: WireField,
  little: boolean,
  meta: ReturnType<typeof field>,
) {
  if (def.base !== (wireTypes[meta.type] ?? 0)) return undefined;
  if (meta.type === "string") {
    const view = bytes.subarray(start, start + def.size);
    const terminator = view.indexOf(0);
    const value = view
      .subarray(0, terminator < 0 ? view.length : terminator)
      .toString("utf8");
    return value || undefined;
  }
  const width = numberTypes[def.base]?.size;
  if (!width || def.size % width || (!meta.array && def.size !== width))
    return undefined;
  const scaled = (pos: number) => {
    const raw = integer(bytes, pos, def.base, little);
    if (raw === null) return null;
    if (meta.unit === "°") return raw * (180 / 2 ** 31);
    return raw / meta.scale - meta.offset;
  };
  if (meta.array) {
    const values = Array.from({ length: def.size / width }, (_, i) =>
      scaled(start + i * width),
    );
    return values.some((v) => v !== null) ? values : undefined;
  }
  const value = scaled(start);
  if (value === null) return undefined;
  return meta.type === "date_time" ? timestamp(value) : value;
}

/** Decodes a bounded Garmin Activity file. No archive entry is written to disk. */
export function decodeActivityFit(input: Uint8Array): FitActivity {
  if (input.byteLength > MAX_FIT_DOWNLOAD_BYTES) throw new FitError("limit");
  let bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50)
    bytes = extractFit(bytes);
  checkFit(bytes.length >= 14 && bytes.toString("ascii", 8, 12) === ".FIT");
  const header = bytes[0];
  if (![12, 14].includes(header) || bytes[1] >> 4 > 2)
    throw new FitError("unsupported-fit");
  const end = header + bytes.readUInt32LE(4);
  checkFit(end + 2 === bytes.length);
  if (header === 14 && bytes.readUInt16LE(12))
    checkFit(fitCrc(bytes.subarray(0, 14)) === 0);
  checkFit(fitCrc(bytes) === 0);

  const result: FitActivity = {
    records: [],
    sessions: [],
    laps: [],
    lengths: [],
    sets: [],
    workoutSteps: [],
    zones: [],
  };
  const definitions = new Map<number, Definition>();
  let cursor = header;
  let records = 0;
  let values = 0;
  let fileType: number | null = null;
  let lastTimestamp: number | null = null;
  while (cursor < end) {
    if (++records > MAX_MESSAGES) throw new FitError("limit");
    const h = bytes[cursor++];
    const compressed = Boolean(h & 0x80);
    const local = compressed ? (h >>> 5) & 3 : h & 15;
    if (!compressed && h & 0x40) {
      checkFit(cursor + 5 <= end && bytes[cursor + 1] <= 1);
      const littleEndian = bytes[cursor + 1] === 0;
      const global = littleEndian
        ? bytes.readUInt16LE(cursor + 2)
        : bytes.readUInt16BE(cursor + 2);
      const count = bytes[cursor + 4];
      cursor += 5;
      checkFit(cursor + count * 3 <= end);
      const fields: WireField[] = [];
      for (let i = 0; i < count; i++, cursor += 3) {
        const size = bytes[cursor + 1];
        checkFit(size > 0);
        fields.push({
          number: bytes[cursor],
          size,
          base: bytes[cursor + 2] & 0x1f,
        });
      }
      let developerBytes = 0;
      if (h & 0x20) {
        checkFit(cursor < end);
        const count = bytes[cursor++];
        checkFit(cursor + count * 3 <= end);
        for (let i = 0; i < count; i++, cursor += 3)
          developerBytes += bytes[cursor + 1];
      }
      definitions.set(local, { global, littleEndian, fields, developerBytes });
      continue;
    }
    const definition = definitions.get(local);
    checkFit(!!definition);
    const group = messageGroups[definition.global];
    const row: FitRow = {};
    if (compressed) {
      checkFit(
        lastTimestamp !== null &&
          !definition.fields.some((field) => field.number === 253),
      );
      const offset = h & 31;
      lastTimestamp += (offset - (lastTimestamp % 32) + 32) % 32;
      const instant = timestamp(lastTimestamp);
      if (instant) row.timestamp = instant;
    }
    for (const wire of definition.fields) {
      const start = cursor;
      cursor += wire.size;
      checkFit(cursor <= end);
      if (
        definition.global === 0 &&
        wire.number === 0 &&
        wire.base === 0 &&
        wire.size === 1
      ) {
        fileType = bytes[start];
        if (fileType !== 4) throw new FitError("unsupported-fit");
      }
      if (wire.number === 253 && wire.base === 6 && wire.size === 4) {
        lastTimestamp = integer(
          bytes,
          start,
          wire.base,
          definition.littleEndian,
        );
      }
      const meta = group && fitFields[group][wire.number];
      if (!meta) continue;
      const value = readField(
        bytes,
        start,
        wire,
        definition.littleEndian,
        meta,
      );
      if (value !== undefined) {
        row[meta.name] = value;
        values += Array.isArray(value) ? value.length : 1;
        if (values > MAX_VALUES) throw new FitError("limit");
      }
    }
    cursor += definition.developerBytes;
    checkFit(cursor <= end);
    if (group && Object.keys(row).length) result[group].push(row);
  }
  checkFit(fileType === 4);
  return result;
}
