pipeline {
  agent { label 'rolatools-ci' }

  options {
    skipDefaultCheckout(true)
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    disableConcurrentBuilds(abortPrevious: true)
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    CI = '1'
    NEXT_TELEMETRY_DISABLED = '1'
  }

  stages {
    stage('Checkout') {
      steps {
        deleteDir()
        checkout scm
      }
    }
    stage('Dependencies') {
      steps {
        sh '''
          test "$(node --version)" = "v$(cat .node-version)"
          test "pnpm@$(pnpm --version)" = "$(node -p 'require("./package.json").packageManager')"
          pnpm install --frozen-lockfile --prefer-offline
        '''
      }
    }
    stage('Tests') {
      steps { sh 'pnpm test' }
    }
    stage('Types') {
      steps { sh 'pnpm lint' }
    }
    stage('Production build') {
      steps { sh 'pnpm build' }
    }
  }

  post {
    cleanup { deleteDir() }
  }
}
