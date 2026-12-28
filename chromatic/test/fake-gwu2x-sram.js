// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
//
// Simulated GWU2X USB-to-JTAG bridge + GW5A-25 TAP + volatile SRAM receiver
// + GW_JTAG (USER1/USER2) virtual-cartridge PSRAM receiver for automated tests.
// This is a software simulation, not real hardware.
//
// Hard-fails immediately if ANY disallowed or permanent-flash JTAG IR opcode
// (0x08, 0x16, 0x3C, 0x3D, 0x3F, 0x71, 0x73, 0x75, 0x7A, etc.) is shifted in.

'use strict';

const gwu2x = require('../gwu2x.js');

const {
  ALLOWED_IR,
  STATUS_BITS,
  FRAME_MAGIC,
  FRAME_HEADER_BYTES,
  FRAME_CRC_BYTES,
  GW_JTAG_CMD,
  GW_JTAG_STATUS,
  GW_JTAG_FLAG,
  PSRAM_ROM_BASE,
  MAX_ROM_BYTES,
  TABLE_FULL_BYTES,
  crc32,
} = gwu2x;

// IEEE 1149.1 TAP state transition table: NEXT[state][tms].
const NEXT = [
  [1, 0],   // 0 TEST_LOGIC_RESET
  [1, 2],   // 1 RUN_TEST_IDLE
  [3, 9],   // 2 SELECT_DR_SCAN
  [4, 5],   // 3 CAPTURE_DR
  [4, 5],   // 4 SHIFT_DR
  [6, 8],   // 5 EXIT1_DR
  [6, 7],   // 6 PAUSE_DR
  [4, 8],   // 7 EXIT2_DR
  [1, 2],   // 8 UPDATE_DR
  [10, 0],  // 9 SELECT_IR_SCAN
  [11, 12], // 10 CAPTURE_IR
  [11, 12], // 11 SHIFT_IR
  [13, 15], // 12 EXIT1_IR
  [13, 14], // 13 PAUSE_IR
  [11, 15], // 14 EXIT2_IR
  [1, 2],   // 15 UPDATE_IR
];

const TEST_LOGIC_RESET = 0;
const CAPTURE_DR = 3;
const SHIFT_DR = 4;
const UPDATE_DR = 8;
const CAPTURE_IR = 10;
const SHIFT_IR = 11;
const UPDATE_IR = 15;

// Explicitly forbidden flash/OTP/efuse/reload/SPI-bypass opcodes.
const FORBIDDEN_IR_OPCODES = new Set([
  0x03, // READ_SRAM
  0x08, // explicitly forbidden per safety policy
  0x0a, // omitted checksum IR command
  0x16, // GW5A SPI flash mode / GW2A SPI bypass
  0x3c, // RELOAD (reboot from flash)
  0x3d, // GW1N SPI flash enable
  0x3f, // GW5A SPI prepare helper
  0x71, // EF_PROGRAM (internal flash program)
  0x73, // internal flash/OTP
  0x75, // EFLASH_ERASE (internal flash erase)
  0x7a, // SWITCH_TO_MCU_JTAG
]);

const ALLOWED_IR_SET = new Set(Object.values(ALLOWED_IR));

function readU32LE(buf, off) {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function viewOf(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return { status: 'ok', data: new DataView(arr.buffer, arr.byteOffset, arr.byteLength) };
}

function createFakeGwu2xSram(how = {}) {
  const idcode = (how.idcode ?? gwu2x.GW5A25_IDCODE) >>> 0;
  const secondIdcode = (how.secondIdcode ?? 0xffffffff) >>> 0;
  const userCode = (how.userCode ?? 0x00001657) >>> 0;

  let tap = TEST_LOGIC_RESET;
  let ir = ALLOWED_IR.IDCODE;
  let irShift = 0;
  let drShift32 = 0n;
  let drCurByte = 0;
  let drBitPos = 0;

  // Simulated GW5A-25 status register.
  let statusReg = (how.initialStatus ?? (STATUS_BITS.MEMORY_ERASE | STATUS_BITS.INIT_DONE | STATUS_BITS.WAKEUP_DONE)) >>> 0;
  let sramErasePollsLeft = how.erasePolls ?? 1;
  let erasePending = false;
  let sramErased = false;
  let sramChunks = [];
  let sramTotalBytes = 0;
  let xferWriteActive = false;

  // Simulated GW_JTAG USER1/USER2 virtual cartridge + table receiver.
  const user1Buf = [];
  let gwResetHeld = false;
  let gwRomExpectedLen = 0;
  let gwRomBaseAddr = 0;
  let gwRomExpectedCrc = 0;
  let gwRomBuffer = null;
  let gwRomReceivedBytes = 0;
  let gwRomValid = false;
  let gwTableSlot = null;
  let gwTableValid = false;
  let gwBooted = false;
  let gwStatusCode = GW_JTAG_STATUS.IDLE;
  let gwLastSeq = 0;
  let gwCorruptNextAckOnce = Boolean(how.gwCorruptAck);
  let gwBadSeqOnce = Boolean(how.gwBadSeq);
  let gwRejectCmdOnce = how.gwRejectCmd ?? null;
  let gwCorruptChunkOnce = how.gwCorruptChunkAtSeq ?? null;
  let gwChunkSeqCount = 0;

  // USB state and telemetry.
  let open = false;
  let tdoOut = [];
  let pendingWaiters = [];
  let txCount = 0;
  let sramTxCount = 0;

  const log = {
    opened: 0,
    closed: 0,
    configured: 0,
    claimed: 0,
    released: 0,
    packetsOut: 0,
    bytesOut: 0,
    ep1Reads: 0,
    ep3Reads: 0,
    irHistory: [],
    forbiddenOpcodes: [],
    unknownUsbCommands: [],
    gwFrames: [],
    gwErrors: [],
    sramErasedCount: 0,
    bootCount: 0,
    resetCount: 0,
  };

  function gwStatusWord() {
    let flags = 0;
    if (gwResetHeld) flags |= GW_JTAG_FLAG.RESET_HELD;
    if (gwRomValid) flags |= GW_JTAG_FLAG.ROM_VALID;
    if (gwTableValid) flags |= GW_JTAG_FLAG.TABLE_VALID;
    if (gwBooted) flags |= GW_JTAG_FLAG.BOOTED;
    return (
      (gwStatusCode & 0xff) |
      ((gwLastSeq & 0xffff) << 8) |
      ((flags & 0xff) << 24)
    ) >>> 0;
  }

  function handleUser1Frame(rawBytes) {
    const frame = new Uint8Array(rawBytes);
    if (frame.length < FRAME_HEADER_BYTES + FRAME_CRC_BYTES) {
      gwStatusCode = GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
      log.gwErrors.push('short-frame');
      return;
    }
    if (frame[0] !== FRAME_MAGIC[0] || frame[1] !== FRAME_MAGIC[1]) {
      gwStatusCode = GW_JTAG_STATUS.BAD_MAGIC;
      log.gwErrors.push('bad-magic');
      return;
    }
    const cmd = frame[2];
    const seq = frame[4] | (frame[5] << 8);
    const payloadLen = frame[6] | (frame[7] << 8);
    if (frame.length !== FRAME_HEADER_BYTES + payloadLen + FRAME_CRC_BYTES) {
      gwStatusCode = GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
      gwLastSeq = seq;
      log.gwErrors.push('length-mismatch');
      return;
    }

    // Optional fault injection: flip a byte before CRC verification on a specific chunk.
    if (gwCorruptChunkOnce !== null && cmd === GW_JTAG_CMD.ROM_CHUNK && gwChunkSeqCount === gwCorruptChunkOnce) {
      frame[FRAME_HEADER_BYTES + 4] ^= 0xff;
      gwCorruptChunkOnce = null;
    }
    if (cmd === GW_JTAG_CMD.ROM_CHUNK) gwChunkSeqCount++;

    const wireCrc = readU32LE(frame, FRAME_HEADER_BYTES + payloadLen);
    const calcCrc = crc32(frame.subarray(0, FRAME_HEADER_BYTES + payloadLen));
    gwLastSeq = seq;

    if (wireCrc !== calcCrc) {
      gwStatusCode = GW_JTAG_STATUS.BAD_CRC;
      log.gwErrors.push(`bad-crc-seq-${seq}`);
      return;
    }

    if (gwRejectCmdOnce !== null && cmd === gwRejectCmdOnce) {
      gwStatusCode = GW_JTAG_STATUS.BAD_STATE;
      gwRejectCmdOnce = null;
      log.gwErrors.push(`injected-reject-cmd-${cmd}`);
      return;
    }

    if (gwBadSeqOnce && cmd === GW_JTAG_CMD.ROM_BEGIN) {
      gwLastSeq = (seq + 7) & 0xffff;
      gwBadSeqOnce = false;
      gwStatusCode = GW_JTAG_STATUS.OK;
      return;
    }

    if (gwCorruptNextAckOnce && cmd === GW_JTAG_CMD.ROM_END) {
      gwCorruptNextAckOnce = false;
      gwStatusCode = GW_JTAG_STATUS.BAD_CRC;
      log.gwErrors.push('injected-rom-end-crc-fail');
      return;
    }

    const payload = frame.subarray(FRAME_HEADER_BYTES, FRAME_HEADER_BYTES + payloadLen);
    log.gwFrames.push({ cmd, seq, payloadLen });

    switch (cmd) {
      case GW_JTAG_CMD.HOLD_RESET:
        gwResetHeld = true;
        gwBooted = false;
        gwRomValid = false;
        gwTableValid = false;
        gwRomBuffer = null;
        gwRomReceivedBytes = 0;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;

      case GW_JTAG_CMD.ROM_BEGIN:
        if (!gwResetHeld || payloadLen !== 12) {
          gwStatusCode = !gwResetHeld ? GW_JTAG_STATUS.BAD_STATE : GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
          break;
        }
        gwRomExpectedLen = readU32LE(payload, 0);
        gwRomBaseAddr = readU32LE(payload, 4);
        gwRomExpectedCrc = readU32LE(payload, 8);
        if (gwRomBaseAddr !== PSRAM_ROM_BASE || gwRomExpectedLen === 0 || gwRomExpectedLen > MAX_ROM_BYTES) {
          gwStatusCode = GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
          break;
        }
        gwRomBuffer = new Uint8Array(gwRomExpectedLen);
        gwRomReceivedBytes = 0;
        gwRomValid = false;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;

      case GW_JTAG_CMD.ROM_CHUNK: {
        if (!gwResetHeld || !gwRomBuffer || payloadLen < 4) {
          gwStatusCode = GW_JTAG_STATUS.BAD_STATE;
          break;
        }
        const offset = readU32LE(payload, 0);
        const chunk = payload.subarray(4);
        if (offset + chunk.length > gwRomExpectedLen) {
          gwStatusCode = GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
          break;
        }
        gwRomBuffer.set(chunk, offset);
        gwRomReceivedBytes += chunk.length;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;
      }

      case GW_JTAG_CMD.ROM_END: {
        if (!gwResetHeld || !gwRomBuffer || payloadLen !== 8) {
          gwStatusCode = GW_JTAG_STATUS.BAD_STATE;
          break;
        }
        const len = readU32LE(payload, 0);
        const expectedCrc = readU32LE(payload, 4);
        if (len !== gwRomExpectedLen || gwRomReceivedBytes !== gwRomExpectedLen) {
          gwStatusCode = GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
          break;
        }
        const actualCrc = crc32(gwRomBuffer);
        if (actualCrc !== expectedCrc || actualCrc !== gwRomExpectedCrc) {
          gwStatusCode = GW_JTAG_STATUS.BAD_CRC;
          log.gwErrors.push('rom-end-crc-mismatch');
          break;
        }
        gwRomValid = true;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;
      }

      case GW_JTAG_CMD.TABLE_WRITE:
        if (!gwResetHeld || payloadLen !== TABLE_FULL_BYTES) {
          gwStatusCode = !gwResetHeld ? GW_JTAG_STATUS.BAD_STATE : GW_JTAG_STATUS.BAD_LEN_OR_ADDR;
          break;
        }
        gwTableSlot = new Uint8Array(payload);
        gwTableValid = true;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;

      case GW_JTAG_CMD.BOOT:
        if (!gwResetHeld || !gwRomValid || payloadLen !== 1) {
          gwStatusCode = GW_JTAG_STATUS.BAD_STATE;
          break;
        }
        if ((payload[0] & 0x01) && !gwTableValid) {
          gwStatusCode = GW_JTAG_STATUS.BAD_STATE;
          break;
        }
        gwResetHeld = false;
        gwBooted = true;
        log.bootCount++;
        gwStatusCode = GW_JTAG_STATUS.OK;
        break;

      default:
        gwStatusCode = GW_JTAG_STATUS.UNKNOWN_CMD;
        log.gwErrors.push(`unknown-cmd-${cmd}`);
        break;
    }
  }

  function applyIr(newIr) {
    const opcode = newIr & 0xff;
    log.irHistory.push(opcode);

    if (FORBIDDEN_IR_OPCODES.has(opcode) || !ALLOWED_IR_SET.has(opcode)) {
      log.forbiddenOpcodes.push(opcode);
      throw new Error(
        `SIMULATED CHIP SAFETY FAULT: Forbidden/disallowed JTAG IR opcode 0x${opcode.toString(16).padStart(2, '0')} shifted!`
      );
    }

    ir = opcode;
    xferWriteActive = false;

    if (opcode === ALLOWED_IR.ISC_ENABLE) {
      statusReg |= STATUS_BITS.SYSTEM_EDIT_MODE;
    } else if (opcode === ALLOWED_IR.ISC_ERASE_SRAM) {
      sramChunks = [];
      sramTotalBytes = 0;
      sramErased = true;
      erasePending = true;
      sramErasePollsLeft = how.erasePolls ?? 1;
      statusReg &= ~(STATUS_BITS.DONE_FINAL | STATUS_BITS.MEMORY_ERASE);
      log.sramErasedCount++;
    } else if (opcode === ALLOWED_IR.XFER_WRITE) {
      xferWriteActive = true;
    } else if (opcode === ALLOWED_IR.XFER_DONE) {
      if (sramTotalBytes > 0) {
        if (how.crcError) {
          statusReg |= STATUS_BITS.CRC_ERROR;
        }
        if (how.gw5aCrcError) {
          statusReg |= STATUS_BITS.GW5A_CRC_ERROR;
        }
        if (how.securityFinal) {
          statusReg |= STATUS_BITS.SECURITY_FINAL;
        }
        if (!how.doneZero && !how.crcError && !how.gw5aCrcError) {
          statusReg |= STATUS_BITS.DONE_FINAL | STATUS_BITS.INIT_DONE | STATUS_BITS.WAKEUP_DONE;
        } else if (how.doneZero) {
          statusReg &= ~STATUS_BITS.DONE_FINAL;
        }
      }
    } else if (opcode === ALLOWED_IR.ISC_DISABLE) {
      statusReg &= ~STATUS_BITS.SYSTEM_EDIT_MODE;
    } else if (opcode === ALLOWED_IR.STATUS) {
      if (erasePending) {
        if (sramErasePollsLeft <= 1) {
          statusReg |= STATUS_BITS.MEMORY_ERASE;
          erasePending = false;
        } else {
          sramErasePollsLeft--;
        }
      }
      if (how.statusOverride !== undefined) {
        statusReg = how.statusOverride >>> 0;
      }
    }
  }

  function pushDrByte(byte) {
    if (ir === ALLOWED_IR.XFER_WRITE && xferWriteActive) {
      sramChunks.push(new Uint8Array([byte]));
      sramTotalBytes++;
    } else if (ir === ALLOWED_IR.USER1) {
      user1Buf.push(byte);
    }
  }

  function clock(tms, tdi) {
    let tdo = 1;
    if (tap === SHIFT_DR) {
      tdo = Number(drShift32 & 1n);
      drShift32 = (drShift32 >> 1n) | (BigInt(tdi & 1) << 63n);
      drCurByte |= (tdi & 1) << drBitPos;
      drBitPos++;
      if (drBitPos === 8) {
        pushDrByte(drCurByte);
        drCurByte = 0;
        drBitPos = 0;
      }
    } else if (tap === SHIFT_IR) {
      tdo = irShift & 1;
      irShift = ((irShift >>> 1) | ((tdi & 1) << 7)) & 0xff;
    }

    const next = NEXT[tap][tms & 1];
    if (next === TEST_LOGIC_RESET) {
      ir = ALLOWED_IR.IDCODE;
      xferWriteActive = false;
      log.resetCount++;
    } else if (next === CAPTURE_IR) {
      irShift = 0x01;
    } else if (next === UPDATE_IR) {
      applyIr(irShift);
    } else if (next === CAPTURE_DR) {
      drCurByte = 0;
      drBitPos = 0;
      if (ir === ALLOWED_IR.IDCODE) {
        drShift32 = BigInt(idcode) | (BigInt(secondIdcode) << 32n);
      } else if (ir === ALLOWED_IR.STATUS) {
        drShift32 = BigInt(statusReg) | 0xffffffff00000000n;
      } else if (ir === ALLOWED_IR.USERCODE) {
        drShift32 = BigInt(userCode) | 0xffffffff00000000n;
      } else if (ir === ALLOWED_IR.USER2) {
        drShift32 = BigInt(gwStatusWord()) | 0xffffffff00000000n;
      } else {
        drShift32 = 0xffffffffffffffffn;
      }
      if (ir === ALLOWED_IR.USER1) {
        user1Buf.length = 0;
      }
    } else if (next === UPDATE_DR) {
      if (ir === ALLOWED_IR.USER1 && drBitPos === 0 && user1Buf.length > 0) {
        handleUser1Frame(user1Buf);
        user1Buf.length = 0;
      }
      drCurByte = 0;
      drBitPos = 0;
    }

    tap = next;
    return tdo;
  }

  function runUsbPacket(bytes) {
    for (let i = 0; i < bytes.length;) {
      const cmd = bytes[i];
      if (cmd === 0x5b || cmd === 0x5c) {
        const count = bytes[i + 1] + 1;
        const val = bytes[i + 2];
        const tdi = (val >>> 7) & 1;
        let read = 0;
        for (let j = 0; j < count; j++) {
          read |= clock((val >>> j) & 1, tdi) << j;
        }
        if (cmd === 0x5c) tdoOut.push(read);
        i += 3;
      } else if (cmd === 0x6b || cmd === 0x6c) {
        const count = bytes[i + 1] + 1;
        const val = bytes[i + 2];
        let read = 0;
        for (let j = 0; j < count; j++) {
          read |= clock(0, (val >>> j) & 1) << j;
        }
        if (cmd === 0x6c) tdoOut.push(read);
        i += 3;
      } else if (cmd === 0x7b || cmd === 0x7c) {
        const count = bytes[i + 1] + 1;
        const payload = bytes.subarray(i + 2, i + 2 + count);
        // Fast path for byte-aligned bulk DR writes (XFER_WRITE / USER1).
        if (cmd === 0x7b && tap === SHIFT_DR && drBitPos === 0 && ir === ALLOWED_IR.XFER_WRITE && xferWriteActive) {
          sramChunks.push(new Uint8Array(payload));
          sramTotalBytes += payload.length;
        } else if (cmd === 0x7b && tap === SHIFT_DR && drBitPos === 0 && ir === ALLOWED_IR.USER1) {
          for (let k = 0; k < payload.length; k++) user1Buf.push(payload[k]);
        } else {
          for (let k = 0; k < count; k++) {
            const val = payload[k];
            let read = 0;
            for (let j = 0; j < 8; j++) {
              read |= clock(0, (val >>> j) & 1) << j;
            }
            if (cmd === 0x7c) tdoOut.push(read);
          }
        }
        i += 2 + count;
      } else if (cmd === 0x9b) {
        const cycles = (bytes[i + 1] | (bytes[i + 2] << 8)) + 1;
        for (let n = 0; n < cycles; n++) clock(0, 1);
        i += 3;
      } else if (cmd === 0xab || cmd === 0xac) {
        i += 2;
      } else if (cmd === 0x20 || cmd === 0x21) {
        i += 3;
      } else if (cmd === 0x8b) {
        i += 1;
      } else {
        log.unknownUsbCommands.push(cmd);
        i += 1;
      }
    }
  }

  const endpoints = [
    { endpointNumber: 1, direction: 'in', type: 'bulk', packetSize: 512 },
    { endpointNumber: 2, direction: 'out', type: 'bulk', packetSize: 512 },
    { endpointNumber: 3, direction: 'in', type: 'bulk', packetSize: 512 },
  ];
  const alternate = {
    alternateSetting: 0,
    interfaceClass: 255,
    interfaceSubclass: 255,
    interfaceProtocol: 255,
    endpoints,
  };
  const configuration = {
    configurationValue: 1,
    interfaces: [{ interfaceNumber: 0, alternate, alternates: [alternate], claimed: false }],
  };

  const device = {
    vendorId: 0x33aa,
    productId: 0x0120,
    productName: 'Simulated GWU2X Chromatic',
    manufacturerName: 'lamplit-test',
    configurations: [configuration],
    configuration: how.unconfigured ? null : configuration,
    get opened() {
      return open;
    },
    async open() {
      if (how.openError) throw how.openError;
      open = true;
      log.opened++;
    },
    async close() {
      open = false;
      log.closed++;
      for (const reject of pendingWaiters.splice(0)) {
        reject(new Error('The transfer was cancelled.'));
      }
    },
    async selectConfiguration(v) {
      if (v !== 1) throw new Error(`No configuration ${v}`);
      this.configuration = configuration;
      log.configured++;
    },
    async claimInterface(n) {
      if (how.claimError) throw how.claimError;
      if (n !== 0 || !this.configuration || this.configuration.configurationValue !== 1) {
        throw new Error(`No interface ${n}`);
      }
      configuration.interfaces[0].claimed = true;
      log.claimed++;
    },
    async releaseInterface() {
      configuration.interfaces[0].claimed = false;
      log.released++;
    },
    async transferOut(ep, data) {
      if (ep !== 2) throw new Error(`Invalid OUT endpoint ${ep}`);
      const buf = data instanceof Uint8Array
        ? data
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      txCount++;
      if (ir === ALLOWED_IR.XFER_WRITE && xferWriteActive) sramTxCount++;
      if (how.disconnectAfterTx !== undefined && txCount >= how.disconnectAfterTx) {
        open = false;
        const err = new Error('The device was disconnected.');
        err.name = 'NetworkError';
        throw err;
      }
      if (how.disconnectAfterSramTx !== undefined && sramTxCount >= how.disconnectAfterSramTx) {
        open = false;
        const err = new Error('USB disconnected mid-SRAM stream.');
        err.name = 'NetworkError';
        throw err;
      }
      log.packetsOut++;
      log.bytesOut += buf.length;
      runUsbPacket(buf);
      return { status: 'ok', bytesWritten: buf.length };
    },
    async transferIn(ep, length) {
      if (how.silent) {
        return new Promise((_, reject) => pendingWaiters.push(reject));
      }
      if (ep === 3) {
        log.ep3Reads++;
        return viewOf([0, 0, 0, 0].slice(0, length));
      }
      if (ep === 1) {
        log.ep1Reads++;
        const chunk = tdoOut.splice(0, length);
        return viewOf(chunk);
      }
      throw new Error(`Invalid IN endpoint ${ep}`);
    },
  };

  function getSramBytes() {
    const out = new Uint8Array(sramTotalBytes);
    let pos = 0;
    for (const c of sramChunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }

  return {
    device,
    log,
    FORBIDDEN_IR_OPCODES,
    get tap() {
      return tap;
    },
    get ir() {
      return ir;
    },
    get sramErased() {
      return sramErased;
    },
    get sramBytes() {
      return getSramBytes();
    },
    get statusReg() {
      return statusReg;
    },
    get romBytes() {
      return gwRomBuffer ? new Uint8Array(gwRomBuffer) : null;
    },
    get romValid() {
      return gwRomValid;
    },
    get tableBytes() {
      return gwTableSlot ? new Uint8Array(gwTableSlot) : null;
    },
    get tableValid() {
      return gwTableValid;
    },
    get resetHeld() {
      return gwResetHeld;
    },
    get booted() {
      return gwBooted;
    },
    get gwStatusWord() {
      return gwStatusWord();
    },
  };
}

module.exports = {
  createFakeGwu2xSram,
  FORBIDDEN_IR_OPCODES,
};
