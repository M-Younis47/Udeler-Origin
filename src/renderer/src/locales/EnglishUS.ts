export const EnglishUS = {
  _meta: {
    name: 'English (US)',
    countryCode: 'us',
    dir: 'ltr'
  },
  words: {
    localDrive: 'Local Drive',
    resume: 'Resume',
    pause: 'Pause',
    stopAll: 'Stop all',
    waiting: 'Waiting',
    inProgress: 'In Progress',
    completed: 'Completed',
    failed: 'Failed',
    drmLocked: 'DRM Locked',
    drmProtected: 'DRM Protected',
    library: 'Library',
    removeAll: 'Remove all',
    goBack: 'Go Back',
    offline: 'Offline',
    files: 'files',
    cancel: 'Cancel',
    new: 'New',
    quiz: 'Quiz',
    understood: 'Understood',
    unlimited: 'Unlimited',
    loading: 'Loading…',
    download: 'Download',
    close: 'Close',
    retry: 'Try again',
    on: 'On',
    off: 'Off'
  },
  components: {
    sidebar: {
      courses: 'My Courses',
      downloads: 'Downloads',
      library: 'Library',
      settings: 'Settings',
      about: 'About',
      lightMode: 'Light mode',
      darkMode: 'Dark mode',
      logout: 'Sign out',
      search: 'Search',
      searchLibrary: 'Search library',
      updateAvailable: 'Update available',
      signedIn: 'Signed in to Udemy',
      personalAccount: 'Personal account',
      businessAccount: 'Udemy Business ({{subdomain}})'
    },
    helpModal: {
      locateToken: 'Locate your Token',
      followSteps: 'Follow these steps in your browser to securely link your account.',
      loginUdemy: 'Open your web browser and log in to your {{udemyBold}} account.',
      pressKey:
        'Press {{f12Key}} (or right-click and select "Inspect") to open the Developer Tools.',
      navigateToApplication:
        'Navigate to the {{applicationStrong}} tab (Chrome/Edge) or {{storageBold}} tab (Firefox).',
      navigateKeys: {
        application: 'Application',
        storage: 'Storage'
      },
      cookies: {
        main: 'Expand {{cookiesStrong}} and click {{udemyURL}}. Find the row named {{tokenCode}}, copy its Value, and paste it below!',
        cookies: 'Cookies'
      },
      gotToken: "I've got my token"
    },
    libraryHealth: {
      title: 'Library health',
      open: 'Check library health',
      intro:
        'Checks every saved file against the fingerprint taken when it was downloaded, and re-downloads any that are damaged.',
      scanning: 'Checking files…',
      runCheck: 'Start check',
      verifyChecksums: 'Verifying Hash Checksums',
      healthy: 'Library is perfectly healthy! All checksums match.',
      corruptedFiles: '{{issuesLength}} Corrupted File(s) Detected',
      reason: 'Reason: {{reason}}',
      delete: 'Delete (Archived)',
      autoRepair: 'Auto-Repair'
    },
    pathAlert: {
      setupRequired: 'Setup Required',
      selectFolder:
        'You need to select a {{downloadFolder}} in the Settings menu before you can save course content to your computer.',
      downloadFolder: 'Download Folder',
      gotIt: 'Got it'
    },
    search: {
      noResults: 'No results found for "{{query}}"',
      titleMatches: 'Lectures',
      transcriptMatches: 'Said in a lecture',
      customEngine: 'Searches the titles and subtitles of everything you have saved',
      closeKey: '{{esc}} to close',
      placeholder: 'Search lecture titles and subtitles'
    },
    globalDownloads: {
      active: 'Active Downloads',
      queued: '{{queueCount}} Queued',
      processing: 'Processing queue...',
      pause: 'Pause Queue',
      resume: 'Resume Queue',
      stopAll: 'Stop all',
      oneCourse: '{{status}}, 1 course',
      manyCourses: '{{status}}, {{count}} courses'
    },
    picker: {
      title: 'Choose what to download',
      subtitle: 'Tick whole sections or single lectures.',
      selectAll: 'Select all',
      selectNone: 'Clear selection',
      sectionCount: '{{selected}} of {{total}}',
      saved: 'Saved',
      drm: 'DRM protected',
      inQueue: 'In the queue',
      downloading: 'Downloading',
      quiz: 'Quiz, opens on Udemy',
      summary: '{{count}} lectures selected',
      summaryWithTime: '{{count}} lectures selected, about {{duration}}',
      download: 'Download selected',
      nothingLeft: 'Every lecture in this course is already saved or in the queue.'
    }
  },
  views: {
    about: {
      app: {
        name: 'Udeler Origin',
        description: 'Download the Udemy courses you own and watch them offline.'
      },
      updateTab: {
        version: 'Version {{appVersion}}'
      },
      zeroTrustBadge:
        'Zero-Trust Audit: {{passedChecks}} IPC checks passed ({{anomalies}} anomalies)',
      updates: {
        title: 'Updates',
        source: 'New versions come from github.com/M-Younis47/Udeler-Origin',
        checking: 'Checking for updates…',
        upToDate: 'You have the latest version',
        available: 'Version {{version}} is available',
        failed: 'Could not reach GitHub to check for updates',
        check: 'Check for updates',
        download: 'Download'
      },
      rows: {
        builtWith: 'Built with',
        builtWithValue: 'Electron 43, React 19, TypeScript and Tailwind CSS 4',
        audit: 'Security audit',
        auditDesc: 'Every channel between the window and the app has a risk tier and a rate limit',
        auditPassed: '{{passedChecks}} checks passed',
        auditAnomalies: '{{anomalies}} anomalies',
        signIn: 'Udemy sign-in',
        signInDesc: 'Stored encrypted on this computer',
        connected: 'Connected',
        licence: 'Licence',
        licenceDesc: 'Open source under the MIT licence'
      }
    },
    library: {
      title: 'Library',
      drive: 'Drive',
      allCourses: 'All courses',
      choose: 'Choose a lecture to play it here.',
      empty: 'Nothing is saved yet. Downloaded lectures appear here.',
      resumes: 'Continues where you stopped.',
      next: 'Next lecture'
    },
    downloads: {
      title: 'Downloads',
      subtitle: 'One lecture at a time. Network errors are retried before a lecture fails.',
      queueStatus: 'Queue: {{status}}',
      controls: {
        title: 'Master Controls',
        subtitle: 'Manage the background worker engine.'
      },
      queueManager: {
        title: 'Pending Tasks Queue',
        subtitle: 'Reorder download priority or cancel upcoming lectures.'
      },
      refreshDisk: 'Refresh',
      playVideo: 'Play Video',
      readContent: 'Read Content',
      pauseAll: 'Pause all',
      resumeAll: 'Resume all',
      jobs: {
        title: 'Courses',
        empty: 'Nothing is downloading. Open a course and choose what to download.',
        browse: 'Browse courses',
        lectures: '{{done}} of {{total}} lectures',
        failed: '{{count}} failed',
        drm: '{{count}} DRM protected',
        pause: 'Pause',
        resume: 'Resume',
        cancel: 'Cancel',
        retry: 'Retry failed',
        showLectures: 'Lectures',
        hideLectures: 'Hide lectures',
        clearFinished: 'Clear finished',
        moveUp: 'Move up',
        where: 'Section {{section}}, lecture {{lecture}}',
        whereLecture: 'Lecture {{lecture}}',
        moveToTop: 'Download next',
        remove: 'Remove from the queue',
        status: {
          downloading: 'Downloading',
          queued: 'Waiting',
          paused: 'Paused',
          done: 'Done',
          failed: 'Done, with failures'
        },
        lecture: {
          queued: 'Waiting',
          downloading: '{{percent}}%',
          paused: 'Paused',
          success: 'Saved',
          error: 'Failed',
          drm: 'DRM protected',
          removed: 'Removed'
        }
      },
      library: {
        scanning: 'Scanning local disk...',
        noFiles: 'No downloaded files found in your settings path.',
        noFilesDrive: 'No downloaded courses found on this drive.',
        countFiles: '{{count}} file(s)'
      },
      deleteMenu: {
        deleteAllFiles: 'Delete All Library Files?',
        description:
          'You are about to permanently erase {{files}} from your local disk. This will clear your entire downloaded library.',
        deleting: 'Deleting...',
        deleteAll: 'Yes, Delete All',
        failed: 'Failed to delete library files.',
        errorOccurred: 'An error occurred while deleting library files.'
      }
    },
    login: {
      errors: {
        tooEarly: 'Login window was closed before authentication completed.',
        tryManual: 'An unexpected error occurred. Please try the manual token method.'
      },
      appDesc: 'Sign in with your Udemy account to see your courses.',
      businessAccount: 'Udemy Business account',
      businessDesc: "Sign in through your company's Udemy",
      orgSubdomain: 'Organization Subdomain',
      waitingLogin: 'Waiting for login...',
      authenticated: 'Authenticated!',
      signInBusiness: 'Sign in via Udemy Business',
      signInNormal: 'Sign in securely via Udemy',
      manualToken: 'or use an access token',
      udemyAccessToken: 'Udemy access token',
      tokenPlaceholder: 'Paste your token',
      howTo: 'How to find your token',
      connecting: 'Connecting to Udemy…',
      manualLogin: 'Sign in',
      endToEnd: 'Your sign-in is stored encrypted on this computer'
    },
    courses: {
      orphanedLectures: {
        archivedVideo: 'Archived Video',
        removedBy: 'Archived (removed by the instructor)'
      },
      title: 'My Courses',
      back: 'All courses',
      chooseDownload: 'Download…',
      lectureCount: '{{count}} lectures',
      details: {
        lecturesTab: 'Lectures',
        aboutTab: 'About this course',
        by: 'By {{names}}',
        rating: 'Rating',
        ratingValue: '{{rating}} ({{count}} ratings)',
        students: 'Students',
        length: 'Length',
        lastUpdated: 'Last updated',
        language: 'Language',
        level: 'Level',
        subtitles: 'Subtitles',
        subtitlesMore: '{{list}} and {{count}} more',
        category: 'Category',
        learn: "What you'll learn",
        requirements: 'Requirements',
        audience: 'Who this course is for',
        description: 'Description',
        openOnUdemy: 'Open on Udemy',
        loading: 'Loading course details…',
        failed: 'The course details could not be loaded.',
        none: 'Udemy has no further details for this course.'
      },
      sectionLabel: 'Section {{number}}: {{title}}',
      sectionMeta: '{{saved}} of {{total}} saved',
      sectionAllSaved: 'All {{total}} saved',
      lecturesSaved: '{{saved}} of {{total}} lectures saved',
      expandAll: 'Expand all',
      collapseAll: 'Collapse all',
      strip: {
        title: '{{status}}: {{title}}',
        more: 'and {{count}} more',
        open: 'Open downloads'
      },
      quizLabel: 'Quiz {{number}}: {{title}}',
      courseCount: '{{count}} courses in your account',
      loading: {
        title: 'Loading your courses from Udemy…',
        connecting: 'Connecting to Udemy',
        progress: '{{loaded}} of {{total}} courses',
        soFar: '{{loaded}} courses so far',
        updating: 'Updating'
      },
      sort: {
        label: 'Sort by',
        accessed: 'Recently accessed',
        updated: 'Last updated',
        enrolled: 'Recently enrolled',
        published: 'Newest',
        title: 'Title (A to Z)',
        rating: 'Highest rated',
        students: 'Most students',
        longest: 'Longest',
        shortest: 'Shortest',
        progress: 'Most progress'
      },
      cardMeta: {
        updated: 'Updated {{date}}',
        published: 'Published {{date}}',
        enrolled: 'Enrolled {{date}}',
        rating: '{{rating}} rating',
        students: '{{count}} students',
        length: '{{length}} of video',
        progress: '{{percent}}% complete'
      },
      courseCountFiltered: '{{shown}} of {{count}} courses',
      table: {
        lecture: 'Lecture',
        length: 'Length',
        status: 'Status'
      },
      status: {
        saved: 'Saved',
        queued: 'Waiting',
        paused: 'Paused',
        failed: 'Failed',
        drm: 'DRM protected',
        downloading: '{{percent}}%',
        retrying: 'Retrying ({{attempt}} of {{max}})'
      },
      errors: {
        authTitle: 'Your Udemy sign-in has expired',
        authBody: 'Udemy no longer accepts the saved sign-in. Sign in again to load your courses.',
        signInAgain: 'Sign in again',
        loadTitle: 'Your courses could not be loaded',
        curriculumTitle: 'This course could not be loaded'
      },
      selectCourse: 'Select {{title}}',
      toolbar: {
        enqueuing: 'Enqueuing…',
        selectedQueue: 'Queue Selected',
        selectAll: 'Select all',
        deselectAll: 'Deselect all',
        search: 'Filter courses',
        refreshCourses: 'Refresh Courses'
      },
      offlineDrive: 'Drive Offline',
      archivedOn: 'Archived on:',
      view: {
        offline: 'View (Offline)',
        content: 'View Content'
      },
      noCourses: 'No courses found',
      fixSearch: 'Try adjusting your search query.',
      curriculum: {
        courseCurriculum: 'Course Curriculum {{currentMapping}}',
        savedTo: '- Saved to {{currentMappingName}}',
        pauseDownloads: 'Pause',
        resumeDownloads: 'Resume',
        stopQueue: 'Stop Queue',
        removeFiles: 'Remove files',
        externalDrive: 'External Drive',
        pin: 'Pin to drive',
        unpin: 'Unpin: {{currentMappingName}}',
        decrypt: 'Decrypting Course Curriculum...',
        deleteFile: 'Delete file'
      },
      delete: {
        title: 'Delete Course Content?',
        subtitle:
          'You are about to permanently erase all downloaded files for {{title}} from your computer disk.',
        noDownloads: 'No Downloads Found',
        noLocalDownloads: 'There are currently no downloaded local files detected on disk for'
      },
      pin: {
        title: 'Pin Course?',
        subtitle:
          'You are about to pin this course to {{volumeName}}. Move existing downloaded files?',
        moving: 'Moving...',
        yesMove: 'Yes, Move Files & Pin',
        noMove: 'No, Pin Only (New Downloads)'
      },
      unpin: {
        title: 'Unpin Course?',
        subtitle:
          'Would you like to automatically transfer downloaded files back to your local folder?',
        yesMove: 'Yes, Move Files & Unpin',
        noMove: 'No, Unpin Only (Leave Files)'
      },
      queue: {
        success: 'Successfully Queued',
        addedQueue: 'Added {{queuedCount}} new item(s) to the background queue.'
      }
    },
    settings: {
      title: 'Settings',
      unsaved: 'Unsaved changes',
      quality: {
        auto: 'Auto (Best Available)',
        highest: 'Highest Resolution',
        lowest: 'Lowest (Save Space)'
      },
      debug: {
        title: 'Troubleshooting',
        subtitle:
          'If you are experiencing issues with missing courses, failed downloads, or unexpected crashes, generate a diagnostic log file to help identify the problem.',
        export: 'Export debug logs',
        exportDesc: 'Save a log file to send with a bug report',
        saved: 'Debug logs saved. Send this file with your bug report.',
        failed: 'Failed to save logs.'
      },
      location: {
        downloadLocation: 'Download location',
        browse: 'Browse…'
      },
      language: {
        title: 'Language',
        select: 'Language of the app'
      },
      app: {
        title: 'App'
      },
      preferences: {
        downloadPref: 'Downloads',
        videoQual: 'Video quality',
        videoQualDesc: 'Used when a lecture comes in several sizes',
        skipAttachments: 'Skip course attachments',
        skipAttachmentsDesc: 'PDFs, source code and other resources',
        skipSub: 'Skip subtitles',
        skipSubDesc: 'Captions are saved next to each video',
        autoRetry: 'Retry longer on network errors',
        autoRetryDesc: '8 attempts instead of 4',
        runBackground: 'Keep running when closed',
        runBackgroundDesc: 'Downloads continue from the tray',
        checkUpdates: 'Check for updates',
        checkUpdatesDesc: 'Look for a new version on GitHub when the app starts'
      },
      network: {
        title: 'Network and schedule',
        maxDownload: 'Maximum download speed',
        kbps: 'Kilobytes per second, 0 for unlimited',
        speedDesc: 'The fastest a download may go'
      },
      schedule: {
        enable: 'Scheduled downloads',
        enableDesc: 'Download only between a start and an end time',
        between: 'Downloads run between {{start}} and {{end}}',
        window: 'Download hours',
        windowDesc: 'Downloads only run in these hours',
        from: 'From',
        to: 'to',
        startTime: 'Start time',
        endTime: 'End time'
      },
      subtitles: {
        title: 'Subtitle languages',
        intro:
          'Udemy offers subtitles in many languages, most of them translated automatically. Choose the ones to save next to each video.',
        all: 'All languages',
        only: 'Only these languages',
        more: '{{list}} and {{count}} more',
        choose: 'Choose…',
        done: 'Done',
        pickOne: 'Choose at least one language.',
        hint: 'A lecture without any of these languages is saved without subtitles. The player shows the subtitles that were saved.'
      },
      vault: {
        title: 'Vault mode',
        subtitle: 'Encrypts downloaded videos and auth tokens on disk using your OS Keychain.'
      },
      storage: {
        title: 'Storage',
        sweeping: 'Cleaning…',
        reclaimedSpace: 'Clean unused files',
        reclaimedDesc: '{{bytes}} saved so far by storing identical files once',
        automaticallySaved: 'Automatically saved via cross-course asset and video deduplication.',
        completeRemoved:
          'Cleanup complete: Permanently removed {{purgedCount}} orphaned files, freeing up {{freedBytes}} of disk space.',
        completeNoFiles:
          'Cleanup complete: No orphaned files found. Your storage is perfectly optimized!'
      },
      moveFolder: {
        title: 'Move Downloaded Files?',
        subtitle:
          'You changed your download location. Would you like to migrate all previously downloaded courses to the new folder?',
        moving: 'Moving Files...',
        yesMove: 'Yes, Move Files',
        noMove: 'No, Leave Them There',
        cancel: 'Cancel Change'
      },
      error: {
        migrationFailed: 'Migration Failed'
      },
      unsavedModal: {
        title: 'Unsaved Changes',
        message: 'You have unsaved changes in Settings. Do you want to save them before leaving?',
        saveAndLeave: 'Save & Continue',
        discardAndLeave: 'Discard Changes',
        stay: 'Keep Editing'
      },
      buttons: {
        savedSuccess: 'Settings saved',
        saveAll: 'Save',
        discard: 'Discard',
        cleanOrphaned: 'Clean up',
        exportDebug: 'Export'
      }
    }
  }
} as const

export default EnglishUS
