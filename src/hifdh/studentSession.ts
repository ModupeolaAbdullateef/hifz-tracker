/** "Remember on this phone" for students: the PIN per personal link, and the last student who logged in. */

const pinKey = (link: string) => `hifdh_pin_${link}`
const LAST_KEY = 'hifdh_student_last'

export function readPin(link: string): string {
  try {
    return localStorage.getItem(pinKey(link)) ?? ''
  } catch {
    return ''
  }
}

export function rememberStudent(link: string, pin: string) {
  try {
    localStorage.setItem(pinKey(link), pin)
    localStorage.setItem(LAST_KEY, link)
  } catch {
    // Storage unavailable: just don't remember.
  }
}

export function forgetStudent(link: string) {
  try {
    localStorage.removeItem(pinKey(link))
    if (localStorage.getItem(LAST_KEY) === link) localStorage.removeItem(LAST_KEY)
  } catch {
    // ignore
  }
}

/** The remembered student's link, if their PIN is still saved on this phone. */
export function lastStudentLink(): string | null {
  try {
    const link = localStorage.getItem(LAST_KEY)
    return link && localStorage.getItem(pinKey(link)) ? link : null
  } catch {
    return null
  }
}
