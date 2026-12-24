// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// The island: a stack of 112 slices, each 192 by 192 little cubes, built for any moment of the year.
#pragma once
#include <cstdint>
#include <cstring>
#include <cmath>
#include <cstdlib>
#include <vector>
#include <algorithm>
enum { N=192, Z=112, C=N/2 };
enum Mat : uint8_t { AIR, GRASS, PATH, ROCK, LEAFA, LEAFB, SPRUCE, WOOD, BIRCH, WALL, ROOF, ROOFD, WINDOW, DOOR, PLANK, FLOW, FLOWER, LANTERN, BUSH, BOAT, REED, SNOWP, SEAT };
struct V { uint8_t m, a; int8_t up; uint8_t x; }; // material, direction it faces (256 = full circle), how much it faces up, extra
struct Model { std::vector<V> g; std::vector<uint8_t> h; float season; float lamp[3]; Model():g((size_t)N*N*Z),h(N*N){} 
  V&at(int x,int y,int z){ return g[((size_t)z*N+y)*N+x]; } bool in(int x,int y,int z){ return x>=0&&y>=0&&z>=0&&x<N&&y<N&&z<Z; } };
static inline uint32_t hash3(int x,int y,int z,int s=0){ uint32_t h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u; h=(h^(h>>13))*1274126177u; h^=h>>16; h*=2246822519u; return h^(h>>13); }
static inline float rnd01(int x,int y,int z,int s=0){ return (hash3(x,y,z,s)&0xffffff)/16777216.f; }
static float vnoise(float x,float y,float z,int s){ int i=floorf(x),j=floorf(y),k=floorf(z); float fx=x-i,fy=y-j,fz=z-k; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy); fz=fz*fz*(3-2*fz); float r=0;
  for(int a=0;a<2;a++)for(int b=0;b<2;b++)for(int c=0;c<2;c++) r+=rnd01(i+a,j+b,k+c,s)*(a?fx:1-fx)*(b?fy:1-fy)*(c?fz:1-fz); return r; }
static uint8_t dir8(float nx,float ny){ return (uint8_t)lrintf(atan2f(ny,nx)*128/float(M_PI)); }
enum { PIER=14 };
float shore(float an);
void build(Model&M,float season); // season 0..1: 0 spring, .25 summer, .5 autumn, .75 winter
