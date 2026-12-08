pipeline {
    agent any

    // Check GitHub for new commits every 5 minutes
    triggers {
        pollSCM('H/5 * * * *')
    }

    stages {
        stage('Install') {
            steps {
                sh '''
                    python3 -m venv venv
                    . venv/bin/activate
                    pip install -r requirements.txt
                '''
            }
        }
        stage('Test') {
            steps {
                sh '''
                    . venv/bin/activate
                    python -m pytest -v --junitxml=test-results.xml
                '''
            }
        }
    }

    post {
        always {
            // Show the test results on the Jenkins build page
            junit allowEmptyResults: true, testResults: 'test-results.xml'
        }
    }
}