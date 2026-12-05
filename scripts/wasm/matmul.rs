// The matrix product of the English voice (site/tts/en/tiny-voca.js, multiply) in WebAssembly with SIMD: four
// floats at a time, four time steps sharing each loaded row of weights. Build: scripts/wasm/build.sh
#![no_std]
use core::arch::wasm32::*;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }

extern "C" { static __heap_base: u8; }

/// where free memory starts (the page puts the weights and the inputs from here on)
#[no_mangle]
pub extern "C" fn heap() -> usize { unsafe { &__heap_base as *const u8 as usize } }

#[inline(always)]
unsafe fn sum(a: v128) -> f32 {
    f32x4_extract_lane::<0>(a) + f32x4_extract_lane::<1>(a) + f32x4_extract_lane::<2>(a) + f32x4_extract_lane::<3>(a)
}

/// y[t][o] = b[o] + sum over i of w[o][i] * x[t][i]   (b may be 0: no bias)
#[no_mangle]
pub unsafe extern "C" fn matmul(x: *const f32, count: usize, w: *const f32, b: *const f32, y: *mut f32, outputs: usize, inputs: usize) {
    let n4 = inputs & !3;
    let mut t = 0;
    while t + 4 <= count {
        let (x0, x1, x2, x3) = (x.add(t * inputs), x.add((t + 1) * inputs), x.add((t + 2) * inputs), x.add((t + 3) * inputs));
        for o in 0..outputs {
            let wr = w.add(o * inputs);
            let (mut a0, mut a1, mut a2, mut a3) = (f32x4_splat(0.0), f32x4_splat(0.0), f32x4_splat(0.0), f32x4_splat(0.0));
            let mut i = 0;
            while i < n4 {
                let wv = v128_load(wr.add(i) as *const v128);
                a0 = f32x4_add(a0, f32x4_mul(wv, v128_load(x0.add(i) as *const v128)));
                a1 = f32x4_add(a1, f32x4_mul(wv, v128_load(x1.add(i) as *const v128)));
                a2 = f32x4_add(a2, f32x4_mul(wv, v128_load(x2.add(i) as *const v128)));
                a3 = f32x4_add(a3, f32x4_mul(wv, v128_load(x3.add(i) as *const v128)));
                i += 4;
            }
            let (mut s0, mut s1, mut s2, mut s3) = (sum(a0), sum(a1), sum(a2), sum(a3));
            while i < inputs {
                let v = *wr.add(i);
                s0 += v * *x0.add(i); s1 += v * *x1.add(i); s2 += v * *x2.add(i); s3 += v * *x3.add(i);
                i += 1;
            }
            let bo = if b.is_null() { 0.0 } else { *b.add(o) };
            *y.add(t * outputs + o) = s0 + bo; *y.add((t + 1) * outputs + o) = s1 + bo;
            *y.add((t + 2) * outputs + o) = s2 + bo; *y.add((t + 3) * outputs + o) = s3 + bo;
        }
        t += 4;
    }
    while t < count {
        let xr = x.add(t * inputs);
        for o in 0..outputs {
            let wr = w.add(o * inputs);
            let mut a = f32x4_splat(0.0);
            let mut i = 0;
            while i < n4 { a = f32x4_add(a, f32x4_mul(v128_load(wr.add(i) as *const v128), v128_load(xr.add(i) as *const v128))); i += 4; }
            let mut s = sum(a);
            while i < inputs { s += *wr.add(i) * *xr.add(i); i += 1; }
            *y.add(t * outputs + o) = s + if b.is_null() { 0.0 } else { *b.add(o) };
        }
        t += 1;
    }
}
