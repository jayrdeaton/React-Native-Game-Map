import type { RefObject } from 'react'
import type { View } from 'react-native'

// What a wheel over the map hands on: where the pointer is in the view (points), how far the wheel went (pixels,
// positive scrolling down), and whether Shift was down, which a game can take as a twist.
export type WheelHandler = (x: number, y: number, pixels: number, turn: boolean) => void

// The scroll wheel is the web's (useWheel.web.ts): on iOS and Android two fingers do its work.
export function useWheel(_ref: RefObject<View | null>, _wheel: WheelHandler) {}
