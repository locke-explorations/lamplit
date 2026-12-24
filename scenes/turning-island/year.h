// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// How the pictures are spread over the year. Two turns of the island are one year, and one year is one day.
#pragma once
#include <cmath>
enum { NV=460, PER=230 };
static float turn_of(int i){ return ((i+NV-128)%PER)/(float)PER; } // cabin, pier and tree stand best at the height of the sunset, picture 128
static float season_of(int i){ // the sunset gets the most pictures
  static const float P[][2]={{0,.40f},{38,.465f},{182,.625f},{292,.80f},{350,.955f},{412,1.10f},{460,1.40f}}; int k=0; while(k<5&&i>=P[k+1][0]) k++; float s=P[k][1]+(P[k+1][1]-P[k][1])*(i-P[k][0])/(P[k+1][0]-P[k][0]); return s-floorf(s); }
