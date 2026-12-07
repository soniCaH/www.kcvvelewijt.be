import type {PreviewValue} from 'sanity'

/**
 * Sanity preview select + prepare for `subject`: the person's name and photo, resolved through the
 * branch the `kind` picks (a player, a staff member or a custom person).
 */

export const subjectPreviewSelect = {
  kind: 'kind',
  playerFirst: 'playerRef.firstName',
  playerLast: 'playerRef.lastName',
  playerPhoto: 'playerRef.transparentImage',
  playerPsdPhoto: 'playerRef.psdImage',
  staffFirst: 'staffRef.firstName',
  staffLast: 'staffRef.lastName',
  staffPhoto: 'staffRef.photo',
  customName: 'customName',
  customPhoto: 'customPhoto',
}

interface SubjectPreviewSelection {
  kind?: string
  playerFirst?: string
  playerLast?: string
  playerPhoto?: PreviewValue['media']
  playerPsdPhoto?: PreviewValue['media']
  staffFirst?: string
  staffLast?: string
  staffPhoto?: PreviewValue['media']
  customName?: string
  customPhoto?: PreviewValue['media']
}

export const prepareSubjectPreview = ({
  kind,
  playerFirst,
  playerLast,
  playerPhoto,
  playerPsdPhoto,
  staffFirst,
  staffLast,
  staffPhoto,
  customName,
  customPhoto,
}: SubjectPreviewSelection) => {
  if (!kind) {
    return {
      title: 'Subject (kind not set)',
      subtitle: 'Subject — unknown',
    }
  }
  if (kind === 'player') {
    const name = [playerFirst, playerLast].filter(Boolean).join(' ')
    return {
      title: name || 'Player (reference unresolved)',
      subtitle: 'Subject — player',
      media: playerPhoto ?? playerPsdPhoto,
    }
  }
  if (kind === 'staff') {
    const name = [staffFirst, staffLast].filter(Boolean).join(' ')
    return {
      title: name || 'Staff (reference unresolved)',
      subtitle: 'Subject — staff',
      media: staffPhoto,
    }
  }
  if (kind === 'custom') {
    return {
      title: customName || 'Custom subject (no name)',
      subtitle: 'Subject — custom',
      media: customPhoto,
    }
  }
  return {
    title: 'Subject (unknown kind)',
    subtitle: `Subject — ${kind}`,
  }
}
