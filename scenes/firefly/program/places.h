// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// written by pack.py
#define LOOKS_BANK 29
#define LOOKS_BANKS 84
#define TITLE_AT 197
#define PLACES 25
#define PLACE_MOMENTS 525
#define DAWN 581
#define START_MOMENT 452
#define START_X 24
#define START_Y 120
#define X0 12
#define Y0 11
#define HOME_X 83
#define HOME_Y 60
#define STARS 3
static const uint8_t SIXTH[160] = {0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 7, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 11, 11, 12, 12, 12, 12, 12, 12, 13, 13, 13, 13, 13, 13, 14, 14, 14, 14, 14, 14, 15, 15, 15, 15, 15, 15, 16, 16, 16, 16, 16, 16, 17, 17, 17, 17, 17, 17, 18, 18, 18, 18, 18, 18, 19, 19, 19, 19, 19, 19, 20, 20, 20, 20, 20, 20, 21, 21, 21, 21, 21, 21, 22, 22, 22, 22, 22, 22, 23, 23, 23, 23, 23, 23, 24, 24, 24, 24, 24, 24, 25, 25, 25, 25, 25, 25, 26, 26, 26, 26};
static const uint8_t split_x[6] = {0, 5, 10, 15, 20, 25};
static const uint8_t split_y[6] = {0, 4, 8, 12, 16, 21};
static const uint8_t friends[16] = {30, 29, 49, 50, 112, 40, 146, 60, 27, 104, 70, 229, 133, 106, 96, 125};
static const uint8_t stars[6] = {149, 152, 89, 22, 61, 146};
static const uint8_t route[8] = {4, 0, 1, 5, 7, 6, 3, 2};
static const uint16_t SCALE[30] = {856, 1046, 1155, 1253, 1379, 1452, 1547, 1602, 1650, 1714, 1750, 1798, 1825, 1849, 1881, 1899, 1923, 1936, 1949, 1964, 1974, 1985, 1992, 1998, 2006, 2011, 2017, 2020, 2023, 2027};
static const uint16_t BASSES[4] = {1452, 1297, 1547, 1379};
