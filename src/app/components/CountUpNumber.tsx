import { useEffect, useState } from 'react'
import { motion, useSpring, useTransform } from 'motion/react'

interface CountUpNumberProps {
  value: number
  className?: string
  duration?: number
}

export function CountUpNumber({ value, className = '', duration = 0.5 }: CountUpNumberProps) {
  const spring = useSpring(0, { duration: duration * 1000, bounce: 0 })
  const display = useTransform(spring, (current) => 
    Math.round(current * 10) / 10
  )

  useEffect(() => {
    spring.set(value)
  }, [spring, value])

  return (
    <motion.span className={className}>
      {display}
    </motion.span>
  )
}
